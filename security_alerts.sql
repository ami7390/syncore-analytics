create table if not exists public.security_alert_limits (
 environment text not null, channel text not null, event_type text not null, actor uuid not null,
 last_sent timestamptz not null default now(), primary key(environment,channel,event_type,actor)
);
alter table public.security_alert_limits enable row level security;
revoke all on public.security_alert_limits from public, anon, authenticated;
grant select, insert, update on public.security_alert_limits to service_role;
create or replace function public.claim_security_alert(p_environment text,p_channel text,p_event text,p_actor uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare claimed boolean;
begin
 insert into public.security_alert_limits as limits(environment,channel,event_type,actor,last_sent)
 values(p_environment,p_channel,p_event,p_actor,now())
 on conflict(environment,channel,event_type,actor) do update set last_sent=now()
 where limits.last_sent <= now() - interval '60 seconds'
 returning true into claimed;
 return coalesce(claimed,false);
end; $$;
revoke all on function public.claim_security_alert(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.claim_security_alert(text,text,text,uuid) to service_role;
