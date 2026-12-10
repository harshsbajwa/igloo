-- secure default: a memory is visible to its author (you + your agents) unless shared with the igloo on purpose
alter table public.memories alter column scope set default 'owner';
-- seeing an org memory no longer means you can rewrite it: only its author or an igloo admin
drop policy memories_update on public.memories;
create policy memories_update on public.memories for update
  using (author_id = auth.uid() or public.is_admin(org_id))
  with check (author_id = auth.uid() or public.is_admin(org_id));
