-- igloo addresses: short and friendly (frosty-otter-42) instead of uuids
create or replace function public.pretty_slug() returns text
language plpgsql volatile set search_path = '' as $$
declare
  adj text[] := array['frosty','snowy','cozy','icy','misty','sunny','sleepy','brave','quiet','lucky',
                      'polar','crisp','gentle','bright','fuzzy','merry','nimble','plucky','silver','starry',
                      'tidy','wild','windy','woolly','zesty','amber','cobalt','coral','mossy','pine'];
  noun text[] := array['otter','puffin','walrus','seal','fox','hare','owl','lynx','moose','yak',
                       'penguin','narwhal','orca','beluga','marten','ermine','caribou','tern','auk','loon',
                       'bear','wolf','badger','heron','plover','krill','muskox','petrel','stoat','gull'];
  candidate text;
begin
  for i in 1..50 loop
    candidate := adj[1 + floor(random() * array_length(adj, 1))::int] || '-' ||
                 noun[1 + floor(random() * array_length(noun, 1))::int] || '-' ||
                 (10 + floor(random() * 90))::int;
    if not exists (select 1 from public.orgs where slug = candidate) then return candidate; end if;
  end loop;
  return candidate || '-' || substr(md5(random()::text), 1, 4);
end $$;

-- every new igloo gets a pretty address, however it was created (web, MCP auto-hatch, RPC)
create or replace function public.tg_org_pretty_slug() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.slug := public.pretty_slug();
  return new;
end $$;
create trigger org_pretty_slug before insert on public.orgs
  for each row execute function public.tg_org_pretty_slug();

-- rename existing machine-looking addresses
update public.orgs set slug = public.pretty_slug()
 where slug ~ '^igloo-[0-9a-f-]{16,}$' or slug ~ '-[0-9a-f]{6,}$';
