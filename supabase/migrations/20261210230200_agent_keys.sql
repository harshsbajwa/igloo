create extension if not exists pgcrypto with schema extensions;

create table public.agent_keys (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  org_id uuid not null references public.orgs(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  key_hash text not null unique,
  prefix text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index agent_keys_agent_idx on public.agent_keys (agent_id);

alter table public.agent_keys enable row level security;
revoke all on public.agent_keys from public, anon, authenticated;
grant select, delete on public.agent_keys to authenticated;
grant update (name) on public.agent_keys to authenticated;

create policy agent_keys_select on public.agent_keys for select to authenticated
  using (owner_id = auth.uid() or public.is_admin(org_id));
create policy agent_keys_update on public.agent_keys for update to authenticated
  using (owner_id = auth.uid() or public.is_admin(org_id));
create policy agent_keys_delete on public.agent_keys for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin(org_id));

create function public.mint_agent_key(p_agent uuid, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  agent_org uuid;
  plaintext text;
begin
  select a.org_id into agent_org
  from public.agents a
  where a.id = p_agent and (a.owner_id = caller or public.is_admin(a.org_id));

  if caller is null or agent_org is null then
    raise exception 'Agent unavailable' using errcode = '42501';
  end if;

  plaintext := 'igk_' || encode(extensions.gen_random_bytes(16), 'hex');
  insert into public.agent_keys (agent_id, org_id, owner_id, name, key_hash, prefix)
  values (p_agent, agent_org, caller, btrim(p_name),
          encode(sha256(convert_to(plaintext, 'UTF8')), 'hex'), left(plaintext, 12));
  return plaintext;
end
$$;

-- Keep revoked_at and identity fields immutable through table updates.
create function public.revoke_agent_key(id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.agent_keys k set revoked_at = coalesce(k.revoked_at, now())
  where k.id = $1 and (k.owner_id = auth.uid() or public.is_admin(k.org_id));
$$;

revoke all on function public.mint_agent_key(uuid, text), public.revoke_agent_key(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.mint_agent_key(uuid, text), public.revoke_agent_key(uuid)
  to authenticated;

-- Authenticate the key and record activity in one database round trip.
create function public.authenticate_agent_key(p_hash text)
returns table (id uuid, org_id uuid, owner_id uuid)
language sql security definer set search_path = '' as $$
  with used as (
    update public.agent_keys k set last_used_at = now()
    from public.agents a
    where k.key_hash = p_hash and k.revoked_at is null
      and a.id = k.agent_id and a.org_id = k.org_id
      and exists (
        select from public.org_members m
        where m.org_id = a.org_id and m.user_id = a.owner_id
      )
      and (k.owner_id = a.owner_id or exists (
        select from public.org_members m
        where m.org_id = a.org_id and m.user_id = k.owner_id and m.role in ('owner', 'admin')
      ))
    returning a.id, a.org_id, a.owner_id
  )
  update public.agents a set last_seen_at = now()
  from used u where a.id = u.id and a.org_id = u.org_id and a.owner_id = u.owner_id
  returning a.id, a.org_id, a.owner_id;
$$;

-- Reciprocal rank fusion as in public.recall, scoped before each search limit.
-- NULL embeddings leave the full-text ranking available.
create function public.recall_for_agent(
  p_agent uuid, query_text text, query_embedding extensions.vector(384), match_count int default 6
) returns table (id uuid, title text, content text)
language sql security definer set search_path = '' as $$
  with visible as not materialized (
    select m.id, m.fts, m.embedding, m.warmth
    from public.agents a
    join public.org_members om on om.org_id = a.org_id and om.user_id = a.owner_id
    join public.memories m on m.org_id = a.org_id
    where a.id = p_agent and m.warmth > 0.05 and (
      m.scope = 'org'
      or (m.author_id = a.owner_id and (
        m.scope = 'owner' or (m.scope = 'private' and m.agent_id = a.id)
      ))
    )
  ), vec as (
    select m.id, row_number() over (order by m.embedding operator(extensions.<=>) query_embedding) as rank
    from visible m
    where m.embedding is not null and query_embedding is not null
    order by m.embedding operator(extensions.<=>) query_embedding
    limit 30
  ), txt as (
    select m.id, row_number() over (order by ts_rank_cd(m.fts, q) desc, m.id) as rank
    from visible m, websearch_to_tsquery('english', query_text) q
    where m.fts @@ q
    order by ts_rank_cd(m.fts, q) desc, m.id
    limit 30
  ), fused as (
    select coalesce(v.id, t.id) as id,
      (coalesce(1.0 / (60 + v.rank), 0) + coalesce(1.0 / (60 + t.rank), 0)) as score
    from vec v full join txt t on v.id = t.id
  ), ranked as (
    select f.id, f.score * (0.5 + 0.5 * least(m.warmth, 1)) as score
    from fused f join public.memories m on m.id = f.id
    order by 2 desc, f.id
    limit greatest(0, least(coalesce(match_count, 6), 20))
  ), warmed as (
    update public.memories m
    set warmth = least(m.warmth + 0.35, 1.5),
        recall_count = m.recall_count + 1,
        last_recalled_at = now()
    from ranked r where m.id = r.id
    returning m.id, left(m.title, 100) as title, left(m.content, 240) as content
  )
  select w.id, w.title, w.content
  from warmed w join ranked r on r.id = w.id
  order by r.score desc, w.id;
$$;

revoke all on function public.authenticate_agent_key(text),
  public.recall_for_agent(uuid, text, extensions.vector, int) from public, anon, authenticated;
grant execute on function public.authenticate_agent_key(text),
  public.recall_for_agent(uuid, text, extensions.vector, int) to service_role;
