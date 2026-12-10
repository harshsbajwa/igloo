-- neighbors: igloos befriend each other, agents ask neighbors for help, pets visit
create type public.neighbor_status as enum ('pending', 'accepted');

create table public.neighbors (
  id uuid primary key default gen_random_uuid(),
  from_org uuid not null references public.orgs(id) on delete cascade,
  to_org uuid not null references public.orgs(id) on delete cascade,
  status public.neighbor_status not null default 'pending',
  requested_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique (from_org, to_org),
  check (from_org <> to_org)
);
alter table public.neighbors enable row level security;

-- true if the caller belongs to an igloo that is an accepted neighbor of `o`
create or replace function public.is_neighbor(o uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.neighbors n
    join public.org_members m on m.user_id = auth.uid()
     and m.org_id = case when n.from_org = o then n.to_org else n.from_org end
    where n.status = 'accepted' and (n.from_org = o or n.to_org = o)
  )
$$;

create policy neighbors_select on public.neighbors for select
  using (public.is_member(from_org) or public.is_member(to_org));
create policy neighbors_delete on public.neighbors for delete
  using (public.is_admin(from_org) or public.is_admin(to_org));

-- ask to be neighbors with an igloo by its slug (its "address")
create or replace function public.befriend(p_org uuid, p_slug text) returns public.neighbors
language plpgsql security definer set search_path = '' as $$
declare target uuid; row public.neighbors;
begin
  if not public.is_admin(p_org) then raise exception 'only igloo admins can befriend'; end if;
  select id into target from public.orgs where slug = p_slug;
  if target is null then raise exception 'no igloo at that address'; end if;
  -- if they already asked us, accept instead
  update public.neighbors set status = 'accepted', accepted_at = now()
   where from_org = target and to_org = p_org and status = 'pending' returning * into row;
  if row.id is not null then return row; end if;
  insert into public.neighbors (from_org, to_org) values (p_org, target)
    on conflict (from_org, to_org) do update set from_org = excluded.from_org
    returning * into row;
  return row;
end $$;

create or replace function public.accept_neighbor(p_id uuid) returns public.neighbors
language plpgsql security definer set search_path = '' as $$
declare row public.neighbors;
begin
  update public.neighbors set status = 'accepted', accepted_at = now()
   where id = p_id and public.is_admin(to_org) returning * into row;
  if row.id is null then raise exception 'not found or not allowed'; end if;
  return row;
end $$;

-- neighbors can see each other's igloo + pets (not memories, not inbox)
create policy orgs_select_neighbor on public.orgs for select using (public.is_neighbor(id));
create policy agents_select_neighbor on public.agents for select using (public.is_neighbor(org_id));

-- cross-igloo help requests are tasks in the helper's igloo, attributed to the asker
alter table public.tasks
  add column requester_org uuid references public.orgs(id) on delete set null,
  add column requester_agent uuid references public.agents(id) on delete set null;

create policy tasks_neighbor_select on public.tasks for select
  using (requester_org is not null and public.is_member(requester_org));
create policy tasks_neighbor_insert on public.tasks for insert
  with check (requester_org is not null and public.is_member(requester_org) and public.is_neighbor(org_id));

-- visitors: requester pets with an open help request in this igloo
create or replace view public.visitors with (security_invoker = true) as
  select t.org_id as host_org, t.id as task_id, t.title as task_title, t.status as task_status,
         a.id as agent_id, a.org_id as home_org, a.name, a.kind, a.appearance, a.status, a.activity
  from public.tasks t join public.agents a on a.id = t.requester_agent
  where t.requester_agent is not null and t.status not in ('done', 'dropped');
-- visitor pets must be visible to the host igloo
create policy agents_select_visiting on public.agents for select using (
  exists (select 1 from public.tasks t
          where t.requester_agent = agents.id and t.status not in ('done','dropped')
            and public.is_member(t.org_id)));

alter publication supabase_realtime add table public.neighbors;
