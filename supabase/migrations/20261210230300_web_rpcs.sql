create function public.create_igloo(p_name text) returns public.orgs
language plpgsql security definer set search_path = '' as $$
declare
  created public.orgs;
  slug_prefix text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception 'Igloo name is required' using errcode = '22023';
  end if;

  slug_prefix := trim(both '-' from left(regexp_replace(lower(btrim(p_name)), '[^a-z0-9]+', '-', 'g'), 60));
  insert into public.orgs (name, slug)
  values (btrim(p_name), coalesce(nullif(slug_prefix, ''), 'igloo') || '-' ||
          replace(gen_random_uuid()::text, '-', ''))
  returning * into created;
  return created;
end;
$$;

create function public.hatch_agent(
  p_org uuid, p_client_id text, p_name text, p_kind text, p_appearance jsonb
) returns public.agents
language plpgsql security invoker set search_path = '' as $$
declare
  hatched public.agents;
begin
  if not public.is_member(p_org) then
    raise exception 'Igloo membership required' using errcode = '42501';
  end if;
  if nullif(btrim(p_client_id), '') is null or nullif(btrim(p_name), '') is null then
    raise exception 'Client ID and agent name are required' using errcode = '22023';
  end if;

  insert into public.agents as a (org_id, owner_id, oauth_client_id, name, kind, appearance, always_on)
  values (p_org, auth.uid(), p_client_id, btrim(p_name), p_kind, coalesce(p_appearance, '{}'::jsonb),
          p_kind = 'always-on')
  on conflict (owner_id, oauth_client_id) do update
  set name = excluded.name, kind = excluded.kind, appearance = excluded.appearance,
      always_on = excluded.always_on
  where a.org_id = excluded.org_id
  returning * into hatched;

  if hatched.id is null then
    raise exception 'This OAuth client already belongs to another igloo' using errcode = '23505';
  end if;
  return hatched;
end;
$$;

create function public.create_invite(p_org uuid, p_email text, p_role public.org_role)
returns public.invites
language plpgsql security invoker set search_path = '' as $$
declare
  created public.invites;
begin
  if not public.is_admin(p_org) then
    raise exception 'Igloo admin access required' using errcode = '42501';
  end if;

  insert into public.invites (org_id, email, role)
  values (p_org, nullif(btrim(p_email), ''), p_role)
  returning * into created;
  return created;
end;
$$;

create function public.invite_preview(token text)
returns table (org_name text, inviter text, role public.org_role)
language sql stable security definer set search_path = '' as $$
  select o.name, coalesce(
    nullif(m.display_name, ''),
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    nullif(u.raw_user_meta_data ->> 'name', ''),
    'An igloo member'
  ), i.role
  from public.invites i
  join public.orgs o on o.id = i.org_id
  join auth.users u on u.id = i.created_by
  left join public.org_members m on m.org_id = i.org_id and m.user_id = i.created_by
  where i.token = $1 and i.accepted_at is null;
$$;

create function public.my_igloos()
returns table (
  id uuid, name text, slug text, decor jsonb, created_by uuid, created_at timestamptz,
  member_count bigint, agent_count bigint, my_role public.org_role
)
language sql stable security invoker set search_path = '' as $$
  select o.id, o.name, o.slug, o.decor, o.created_by, o.created_at,
    (select count(*) from public.org_members m where m.org_id = o.id),
    (select count(*) from public.agents a where a.org_id = o.id),
    mine.role
  from public.org_members mine
  join public.orgs o on o.id = mine.org_id
  where mine.user_id = auth.uid()
  order by o.created_at desc, o.id;
$$;

create function public.igloo_snapshot(p_org uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'org', to_jsonb(o),
    'members', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at, m.user_id)
      from public.org_members m where m.org_id = o.id
    ), '[]'::jsonb),
    'agents', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.created_at, a.id)
      from public.agents a where a.org_id = o.id
    ), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id desc)
      from public.tasks t where t.org_id = o.id and t.status in ('open', 'claimed', 'doing', 'blocked')
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(to_jsonb(msg) order by msg.created_at desc, msg.id desc)
      from (
        select * from public.messages m where m.org_id = o.id
        order by m.created_at desc, m.id desc limit 50
      ) msg
    ), '[]'::jsonb),
    'memories', coalesce((
      select jsonb_agg(to_jsonb(mem) order by mem.created_at desc, mem.id desc)
      from (
        select m.id, m.title, m.content, m.scope, m.warmth, m.agent_id, m.created_at
        from public.memories m where m.org_id = o.id
        order by m.created_at desc, m.id desc limit 200
      ) mem
    ), '[]'::jsonb)
  )
  from public.orgs o
  where o.id = p_org and public.is_member(o.id);
$$;

revoke execute on function
  public.create_igloo(text), public.hatch_agent(uuid, text, text, text, jsonb),
  public.create_invite(uuid, text, public.org_role), public.invite_preview(text),
  public.my_igloos(), public.igloo_snapshot(uuid)
from public, anon, authenticated;

grant execute on function
  public.create_igloo(text), public.hatch_agent(uuid, text, text, text, jsonb),
  public.create_invite(uuid, text, public.org_role), public.my_igloos(), public.igloo_snapshot(uuid)
to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;

create extension if not exists supabase_vault with schema vault;

create function public.tg_queue_embedding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  embed_url text;
  embed_key text;
begin
  select decrypted_secret into embed_url from vault.decrypted_secrets where name = 'igloo_embed_url';
  select decrypted_secret into embed_key from vault.decrypted_secrets where name = 'igloo_embed_service_key';

  if nullif(embed_url, '') is not null and nullif(embed_key, '') is not null then
    perform net.http_post(
      url := embed_url,
      body := jsonb_build_object('table', tg_table_name, 'id', new.id),
      headers := jsonb_build_object('content-type', 'application/json', 'x-igloo-embed-key', embed_key),
      timeout_milliseconds := 30000
    );
  end if;
  return new;
end;
$$;

revoke execute on function public.tg_queue_embedding() from public, anon, authenticated;

create trigger memory_queue_embedding
after insert on public.memories
for each row when (new.embedding is null)
execute function public.tg_queue_embedding();

create trigger watch_queue_embedding
after insert on public.watches
for each row when (new.embedding is null)
execute function public.tg_queue_embedding();

create trigger memory_watch_after_embedding
after update of embedding on public.memories
for each row when (old.embedding is null and new.embedding is not null)
execute function public.tg_memory_watch();
