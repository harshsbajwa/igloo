-- pets reflect reality: a session that stops checking in drifts to idle, then to sleep
create or replace function public.decay_agent_status() returns void
language sql security definer set search_path = '' as $$
  update public.agents set status = 'idle'
   where status in ('working', 'blocked') and not always_on
     and coalesce(last_seen_at, created_at) < now() - interval '20 minutes';
  update public.agents set status = 'asleep', activity = null
   where status = 'idle' and not always_on
     and coalesce(last_seen_at, created_at) < now() - interval '2 hours';
$$;
select cron.schedule('igloo-status-decay', '*/5 * * * *', 'select public.decay_agent_status()');
