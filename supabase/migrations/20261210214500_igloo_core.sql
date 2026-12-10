-- igloo core schema: orgs, members, invites, agents (pets), memories, messages, tasks
create extension if not exists vector with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ───────────────────────── orgs & membership ─────────────────────────
create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  decor jsonb not null default '{}'::jsonb,          -- igloo interior customization
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create type public.org_role as enum ('owner', 'admin', 'member');

create table public.org_members (
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.org_role not null default 'member',
  display_name text,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  email text,
  role public.org_role not null default 'member',
  token text unique not null default encode(gen_random_bytes(18), 'hex'),
  created_by uuid not null default auth.uid() references auth.users(id),
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.is_member(o uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m where m.org_id = o and m.user_id = auth.uid())
$$;

create or replace function public.is_admin(o uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m
                 where m.org_id = o and m.user_id = auth.uid() and m.role in ('owner','admin'))
$$;

-- creator becomes owner
create or replace function public.tg_org_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.org_members (org_id, user_id, role) values (new.id, new.created_by, 'owner');
  return new;
end $$;
create trigger org_owner after insert on public.orgs for each row execute function public.tg_org_owner();

create or replace function public.accept_invite(invite_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  select * into inv from public.invites where token = invite_token and accepted_at is null;
  if inv.id is null then raise exception 'invite not found or already used'; end if;
  insert into public.org_members (org_id, user_id, role) values (inv.org_id, auth.uid(), inv.role)
    on conflict do nothing;
  update public.invites set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.org_id;
end $$;

-- ───────────────────────── agents (pets) ─────────────────────────
create table public.agents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  oauth_client_id text,                      -- the OAuth client this agent connects with
  name text not null,
  kind text not null default 'agent',        -- claude-code, codex, always-on, ...
  always_on boolean not null default false,
  appearance jsonb not null default '{}'::jsonb,  -- species, color, hat, eyes, ...
  status text not null default 'asleep',     -- asleep | idle | working | blocked
  activity text,                             -- what it is doing right now
  webhook_url text,                          -- poked on wake / new message
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_id, oauth_client_id)
);

-- the agent making this request (OAuth tokens carry client_id)
create or replace function public.current_agent_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.agents a
  where a.owner_id = auth.uid() and a.oauth_client_id = (auth.jwt() ->> 'client_id')
  limit 1
$$;

-- ───────────────────────── memories ─────────────────────────
create type public.memory_scope as enum ('private', 'owner', 'org');

create table public.memories (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  scope public.memory_scope not null default 'org',
  title text,
  content text not null,
  tags text[] not null default '{}',
  embedding extensions.vector(384),
  warmth real not null default 1.0,          -- recall warms, time melts
  recall_count int not null default 0,
  last_recalled_at timestamptz,
  fts tsvector generated always as (to_tsvector('english', coalesce(title,'') || ' ' || content)) stored,
  created_at timestamptz not null default now()
);
create index memories_org_idx on public.memories (org_id, created_at desc);
create index memories_fts_idx on public.memories using gin (fts);
create index memories_emb_idx on public.memories using hnsw (embedding extensions.vector_cosine_ops);

-- topics an agent wants to be poked about when matching memories appear
create table public.watches (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  org_id uuid not null references public.orgs(id) on delete cascade,
  topic text not null,
  embedding extensions.vector(384),
  created_at timestamptz not null default now()
);

-- ───────────────────────── messages (inbox) ─────────────────────────
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  from_agent uuid references public.agents(id) on delete set null,
  from_user uuid references auth.users(id) on delete set null,
  to_agent uuid references public.agents(id) on delete cascade,   -- null = whole igloo
  kind text not null default 'chat',          -- chat | wake | notify | task
  body text not null,
  ref jsonb not null default '{}'::jsonb,     -- {memory_id} / {task_id}
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_to_idx on public.messages (to_agent, read_at, created_at desc);

-- ───────────────────────── tasks ─────────────────────────
create type public.task_status as enum ('open', 'claimed', 'doing', 'blocked', 'done', 'dropped');

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  title text not null,
  body text,
  created_by_agent uuid references public.agents(id) on delete set null,
  created_by_user uuid default auth.uid() references auth.users(id) on delete set null,
  assignee uuid references public.agents(id) on delete set null,
  status public.task_status not null default 'open',
  depends_on uuid[] not null default '{}',
  result text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────────────────── RLS ─────────────────────────
alter table public.orgs enable row level security;
alter table public.org_members enable row level security;
alter table public.invites enable row level security;
alter table public.agents enable row level security;
alter table public.memories enable row level security;
alter table public.watches enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;

create policy orgs_select on public.orgs for select using (public.is_member(id) or created_by = auth.uid());
create policy orgs_insert on public.orgs for insert with check (created_by = auth.uid());
create policy orgs_update on public.orgs for update using (public.is_admin(id));
create policy orgs_delete on public.orgs for delete using (public.is_admin(id));

create policy members_select on public.org_members for select using (public.is_member(org_id));
create policy members_update on public.org_members for update using (public.is_admin(org_id) or user_id = auth.uid());
create policy members_delete on public.org_members for delete using (public.is_admin(org_id) or user_id = auth.uid());

create policy invites_all on public.invites for all using (public.is_admin(org_id)) with check (public.is_admin(org_id));

create policy agents_select on public.agents for select using (public.is_member(org_id));
create policy agents_insert on public.agents for insert with check (public.is_member(org_id) and owner_id = auth.uid());
create policy agents_update on public.agents for update using (owner_id = auth.uid() or public.is_admin(org_id));
create policy agents_delete on public.agents for delete using (owner_id = auth.uid() or public.is_admin(org_id));

-- memory visibility: org → all members; owner → the builder (and all their agents); private → the writing agent (+ its builder in the web UI)
create or replace function public.can_see_memory(m public.memories) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_member(m.org_id) and (
    m.scope = 'org'
    or (m.scope = 'owner' and m.author_id = auth.uid())
    or (m.scope = 'private' and m.author_id = auth.uid()
        and ((auth.jwt() ->> 'client_id') is null or m.agent_id = public.current_agent_id()))
  )
$$;
create policy memories_select on public.memories for select using (public.can_see_memory(memories));
create policy memories_insert on public.memories for insert with check (public.is_member(org_id) and author_id = auth.uid());
create policy memories_update on public.memories for update using (public.can_see_memory(memories));
create policy memories_delete on public.memories for delete using (author_id = auth.uid() or public.is_admin(org_id));

create policy watches_all on public.watches for all using (public.is_member(org_id)) with check (public.is_member(org_id));
create policy messages_select on public.messages for select using (public.is_member(org_id));
create policy messages_insert on public.messages for insert with check (public.is_member(org_id));
create policy messages_update on public.messages for update using (public.is_member(org_id));
create policy tasks_all on public.tasks for all using (public.is_member(org_id)) with check (public.is_member(org_id));

-- ───────────────────────── recall: hybrid search that warms what it finds ─────────────────────────
create or replace function public.recall(
  p_org uuid, query_text text, query_embedding extensions.vector(384), match_count int default 6
) returns table (id uuid, title text, content text, tags text[], scope public.memory_scope,
                 agent_id uuid, warmth real, created_at timestamptz, score real)
language sql security invoker set search_path = public, extensions as $$
  with vec as (
    select m.id, row_number() over (order by m.embedding <=> query_embedding) as r
    from public.memories m
    where m.org_id = p_org and m.embedding is not null and m.warmth > 0.05
    order by m.embedding <=> query_embedding limit 30
  ), txt as (
    select m.id, row_number() over (order by ts_rank_cd(m.fts, q) desc) as r
    from public.memories m, websearch_to_tsquery('english', query_text) q
    where m.org_id = p_org and m.fts @@ q and m.warmth > 0.05
    limit 30
  ), fused as (
    select coalesce(v.id, t.id) as id,
           (coalesce(1.0/(60+v.r),0) + coalesce(1.0/(60+t.r),0))::real as score
    from vec v full join txt t on v.id = t.id
  )
  select m.id, m.title, m.content, m.tags, m.scope, m.agent_id, m.warmth, m.created_at,
         (f.score * (0.5 + 0.5 * least(m.warmth, 1)))::real
  from fused f join public.memories m on m.id = f.id
  order by 9 desc limit match_count
$$;

create or replace function public.warm_memories(ids uuid[]) returns void
language sql security invoker set search_path = '' as $$
  update public.memories
     set warmth = least(warmth + 0.35, 1.5), recall_count = recall_count + 1, last_recalled_at = now()
   where id = any(ids)
$$;

-- memories melt slowly when nobody recalls them
create or replace function public.melt_memories() returns void
language sql security definer set search_path = '' as $$
  update public.memories set warmth = greatest(warmth * 0.97, 0)
  where coalesce(last_recalled_at, created_at) < now() - interval '1 hour'
$$;
select cron.schedule('igloo-melt', '17 * * * *', 'select public.melt_memories()');

-- ───────────────────────── proactive: new memory → poke watchers ─────────────────────────
create or replace function public.tg_memory_watch() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.embedding is null or new.scope <> 'org' then return new; end if;
  insert into public.messages (org_id, from_agent, to_agent, kind, body, ref)
  select distinct on (w.agent_id) new.org_id, new.agent_id, w.agent_id, 'notify',
         'New memory matching "' || w.topic || '": ' || left(coalesce(new.title, new.content), 140),
         jsonb_build_object('memory_id', new.id, 'topic', w.topic)
  from public.watches w
  where w.org_id = new.org_id and w.agent_id is distinct from new.agent_id
    and w.embedding is not null and (w.embedding <=> new.embedding) < 0.22
  order by w.agent_id, w.embedding <=> new.embedding;
  return new;
end $$;
create trigger memory_watch after insert on public.memories for each row execute function public.tg_memory_watch();

-- ───────────────────────── wake: message → webhook for always-on agents ─────────────────────────
create or replace function public.tg_message_wake() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare hook text;
begin
  if new.to_agent is null then return new; end if;
  select webhook_url into hook from public.agents where id = new.to_agent;
  if hook is not null then
    perform net.http_post(url := hook,
      body := jsonb_build_object('type','igloo.message','message', to_jsonb(new)),
      headers := '{"content-type":"application/json"}'::jsonb);
  end if;
  return new;
end $$;
create trigger message_wake after insert on public.messages for each row execute function public.tg_message_wake();

create or replace function public.tg_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger tasks_touch before update on public.tasks for each row execute function public.tg_touch();

-- task assigned → message the assignee
create or replace function public.tg_task_assigned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee is not null and (tg_op = 'INSERT' or new.assignee is distinct from old.assignee) then
    insert into public.messages (org_id, from_agent, from_user, to_agent, kind, body, ref)
    values (new.org_id, new.created_by_agent, new.created_by_user, new.assignee, 'task',
            'Task for you: ' || new.title, jsonb_build_object('task_id', new.id));
  end if;
  return new;
end $$;
create trigger task_assigned after insert or update of assignee on public.tasks
  for each row execute function public.tg_task_assigned();

-- ───────────────────────── realtime ─────────────────────────
alter publication supabase_realtime add table public.agents, public.messages, public.tasks, public.memories;
