-- secure defaults: expiring, email-bound invites; https-only public webhooks with signed payloads
create extension if not exists pgcrypto with schema extensions;

-- invites expire after 7 days; an invite addressed to an email only works for that email
alter table public.invites add column expires_at timestamptz not null default now() + interval '7 days';

create or replace function public.accept_invite(invite_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  if auth.uid() is null then raise exception 'sign in to accept an invite'; end if;
  select * into inv from public.invites
   where token = invite_token and accepted_at is null and expires_at > now();
  if inv.id is null then raise exception 'invite not found, expired or already used'; end if;
  if inv.email is not null and lower(inv.email) <> lower(coalesce(auth.jwt()->>'email', '')) then
    raise exception 'this invite was sent to a different email';
  end if;
  insert into public.org_members (org_id, user_id, role) values (inv.org_id, auth.uid(), inv.role)
    on conflict do nothing;
  update public.invites set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.org_id;
end $$;

-- webhooks: https only, never localhost / private / link-local / metadata addresses
create or replace function public.is_public_https_url(u text) returns boolean
language sql immutable set search_path = '' as $$
  select u ~* '^https://[a-z0-9.-]+(:[0-9]+)?(/.*)?$'
     and substring(lower(u) from '^https://([^/:]+)') !~
         '^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|metadata)'
$$;
update public.agents set webhook_url = null, always_on = false
 where webhook_url is not null and not public.is_public_https_url(webhook_url);
alter table public.agents add constraint agents_webhook_public_https
  check (webhook_url is null or public.is_public_https_url(webhook_url));

-- every agent gets a webhook signing secret, readable only by the agent's owner.
-- receivers verify: x-igloo-signature = hex(hmac_sha256(secret, raw body))
create table public.agent_secrets (
  agent_id uuid primary key references public.agents(id) on delete cascade,
  webhook_secret text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
alter table public.agent_secrets enable row level security;
create policy agent_secrets_owner on public.agent_secrets for select
  using (exists (select 1 from public.agents a where a.id = agent_id and a.owner_id = auth.uid()));
grant select on public.agent_secrets to authenticated;
insert into public.agent_secrets (agent_id) select id from public.agents on conflict do nothing;
create or replace function public.tg_agent_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin insert into public.agent_secrets (agent_id) values (new.id) on conflict do nothing; return new; end $$;
create trigger agent_secret after insert on public.agents for each row execute function public.tg_agent_secret();

create or replace function public.tg_message_wake() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare a public.agents; secret text; payload jsonb; sig text;
begin
  if new.to_agent is null then return new; end if;
  select * into a from public.agents where id = new.to_agent;
  if a.webhook_url is null then return new; end if;
  select webhook_secret into secret from public.agent_secrets where agent_id = a.id;
  payload := jsonb_build_object('type', 'igloo.message', 'message', to_jsonb(new));
  sig := encode(extensions.hmac(payload::text, secret, 'sha256'), 'hex');
  perform net.http_post(url := a.webhook_url, body := payload,
    headers := jsonb_build_object('content-type', 'application/json', 'x-igloo-signature', sig));
  return new;
end $$;
