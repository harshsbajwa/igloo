\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-000000000001', 'igloo-smoke-owner@example.invalid'),
  ('20000000-0000-0000-0000-000000000002', 'igloo-smoke-member@example.invalid'),
  ('20000000-0000-0000-0000-000000000003', 'igloo-smoke-outsider@example.invalid');

insert into public.orgs (id, name, slug, created_by) values (
  '21000000-0000-0000-0000-000000000001', 'RLS Smoke Test', 'igloo-rls-smoke-test',
  '20000000-0000-0000-0000-000000000001'
);
insert into public.org_members (org_id, user_id, role) values (
  '21000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'member'
);

insert into public.agents (id, org_id, owner_id, name, oauth_client_id) values
  ('22000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 'Writing pet', 'smoke-writing-client'),
  ('22000000-0000-0000-0000-000000000002', '21000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 'Sibling pet', 'smoke-sibling-client');

insert into public.memories (org_id, agent_id, author_id, scope, content) values
  ('21000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 'org', 'Shared smoke-test memory'),
  ('21000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001',
   '20000000-0000-0000-0000-000000000001', 'private', 'Private smoke-test memory');

set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000003","role":"authenticated"}';
do $$
begin
  if exists (select from public.memories where org_id = '21000000-0000-0000-0000-000000000001')
     or public.igloo_snapshot('21000000-0000-0000-0000-000000000001') is not null then
    raise exception 'Non-member can see an igloo''s data';
  end if;
  raise notice 'PASS: non-member sees neither memories nor snapshot';
end;
$$;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000002","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.memories where org_id = '21000000-0000-0000-0000-000000000001'
      and scope = 'org') <> 1
     or (select count(*) from public.memories where org_id = '21000000-0000-0000-0000-000000000001'
         and scope = 'private') <> 0
     or jsonb_array_length(public.igloo_snapshot('21000000-0000-0000-0000-000000000001')->'memories')
        is distinct from 1 then
    raise exception 'Member should see exactly the shared memory';
  end if;
  raise notice 'PASS: member sees only the shared memory, including in the snapshot';
end;
$$;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated","client_id":"smoke-sibling-client"}';
do $$
begin
  if exists (select from public.memories where org_id = '21000000-0000-0000-0000-000000000001'
             and scope = 'private') then
    raise exception 'Sibling OAuth client can see a private memory';
  end if;
  raise notice 'PASS: sibling OAuth client cannot see the private memory';
end;
$$;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated","client_id":"smoke-writing-client"}';
do $$
begin
  if not exists (select from public.memories where org_id = '21000000-0000-0000-0000-000000000001'
                 and scope = 'private') then
    raise exception 'Writing OAuth client cannot see its private memory';
  end if;
  raise notice 'PASS: writing OAuth client can see its private memory';
end;
$$;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated"}';
do $$
begin
  if not exists (select from public.memories where org_id = '21000000-0000-0000-0000-000000000001'
                 and scope = 'private') then
    raise exception 'Author on the web cannot see their private memory';
  end if;
  raise notice 'PASS: author on the web retains private memory visibility';
end;
$$;

rollback;
