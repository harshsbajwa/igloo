-- pre-submission lockdown
-- 1. members could edit their own row, i.e. promote themselves to owner. Only admins change roles now.
drop policy members_update on public.org_members;
create policy members_update on public.org_members for update
  using (public.is_admin(org_id)) with check (public.is_admin(org_id));

-- 2. messages: no impersonation, and nobody rewrites a message; only read receipts can change
drop policy messages_insert on public.messages;
create policy messages_insert on public.messages for insert with check (
  public.is_member(org_id)
  and (from_user is null or from_user = auth.uid())
  and (from_agent is null or exists (select 1 from public.agents a
        where a.id = from_agent and a.owner_id = auth.uid() and a.org_id = messages.org_id))
);
revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

-- 3. maintenance jobs are for cron only
revoke execute on function public.melt_memories() from public, anon, authenticated;
revoke execute on function public.decay_agent_status() from public, anon, authenticated;

-- 4. nothing that changes data runs for signed-out visitors (invite_preview stays public on purpose)
revoke execute on function public.befriend(uuid, text), public.accept_neighbor(uuid),
  public.accept_invite(text) from public, anon;
grant execute on function public.befriend(uuid, text), public.accept_neighbor(uuid),
  public.accept_invite(text) to authenticated;

-- 5. signed-out visitors have no business writing to any table (RLS already blocks; belt and braces)
revoke insert, update, delete on all tables in schema public from anon;
