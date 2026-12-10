-- deleting a builder shouldn't be blocked by things they created
alter table public.orgs drop constraint orgs_created_by_fkey,
  add constraint orgs_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table public.orgs alter column created_by drop not null;
alter table public.invites drop constraint invites_created_by_fkey,
  add constraint invites_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table public.invites alter column created_by drop not null;
