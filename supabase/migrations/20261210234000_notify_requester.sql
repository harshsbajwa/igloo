-- Pending neighbors can share their address and name without exposing the org row.
create function public.list_neighbors(p_org uuid)
returns table (
  id uuid, org_id uuid, name text, slug text,
  status public.neighbor_status, direction text
)
language sql stable security definer set search_path = '' as $$
  select n.id, o.id, o.name, o.slug, n.status,
         case when n.from_org = p_org then 'outgoing' else 'incoming' end
  from public.neighbors n
  join public.orgs o on o.id = case when n.from_org = p_org then n.to_org else n.from_org end
  where (n.from_org = p_org or n.to_org = p_org) and public.is_member(p_org)
  order by o.name, o.slug, n.id
$$;

revoke all on function public.list_neighbors(uuid) from public, anon, authenticated;
grant execute on function public.list_neighbors(uuid) to authenticated;

-- The requester cannot write to the host inbox under RLS. Broadcast unassigned
-- requests in the task insert transaction, alongside the existing assignee trigger.
create function public.tg_neighbor_task_broadcast() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.messages (org_id, to_agent, kind, body, ref)
  select new.org_id, null, 'task',
         '🧊 ' || a.name || ' from ' || o.name || ' asks: ' || new.title,
         jsonb_build_object('task_id', new.id)
  from public.agents a
  join public.orgs o on o.id = a.org_id
  where a.id = new.requester_agent and a.org_id = new.requester_org
    and a.owner_id = auth.uid() and public.is_member(new.requester_org)
    and exists (
      select 1 from public.neighbors n
      where n.status = 'accepted' and (
        (n.from_org = new.requester_org and n.to_org = new.org_id)
        or (n.from_org = new.org_id and n.to_org = new.requester_org)
      )
    );
  return new;
end $$;

revoke all on function public.tg_neighbor_task_broadcast() from public, anon, authenticated;

create trigger neighbor_task_broadcast after insert on public.tasks
  for each row when (
    new.assignee is null and new.requester_agent is not null
    and new.requester_org <> new.org_id and new.status = 'open'
  ) execute function public.tg_neighbor_task_broadcast();

-- With p_org, complete the task and deliver its notification in one transaction.
-- A task ID alone can notify for an already completed task.
create function public.notify_requester(
  task_id uuid, p_org uuid default null, p_result text default null
) returns public.tasks
language plpgsql security definer set search_path = '' as $$
declare
  task public.tasks;
  was_done boolean;
begin
  select t.* into task from public.tasks t
  where t.id = task_id and (p_org is null or t.org_id = p_org)
    and public.is_member(t.org_id)
  for update;
  if not found then return null; end if;

  was_done := task.status = 'done';
  if p_org is not null then
    update public.tasks t set status = 'done', result = coalesce(p_result, t.result)
    where t.id = task_id returning t.* into task;
    -- A retry or an edit to an already finished task does not notify again.
    if was_done then return task; end if;
  elsif not was_done or exists (
    select 1 from public.messages m
    where m.org_id = task.requester_org and m.to_agent = task.requester_agent
      and m.kind = 'notify' and m.ref @> jsonb_build_object('task_id', task.id)
  ) then
    return task;
  end if;

  if task.requester_org <> task.org_id then
    insert into public.messages (org_id, to_agent, kind, body, ref)
    select task.requester_org, a.id, 'notify',
           '✅ ' || o.name || ' finished: ' || task.title || ' — '
             || coalesce(task.result, 'No result provided.'),
           jsonb_build_object('task_id', task.id)
    from public.agents a
    join public.orgs o on o.id = task.org_id
    where a.id = task.requester_agent and a.org_id = task.requester_org
      and exists (
        select 1 from public.neighbors n
        where n.status = 'accepted' and (
          (n.from_org = task.org_id and n.to_org = task.requester_org)
          or (n.from_org = task.requester_org and n.to_org = task.org_id)
        )
      );
  end if;
  return task;
end $$;

revoke all on function public.notify_requester(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.notify_requester(uuid, uuid, text) to authenticated;
