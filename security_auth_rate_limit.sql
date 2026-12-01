-- Apply before enabling REQUIRE_AUTH_RATE_LIMIT. All counters are server-only.
create table if not exists public.auth_attempt_limits (
 environment text not null, scope text not null, bucket text not null,
 attempts integer not null, expires_at timestamptz not null,
 primary key(environment,scope,bucket)
);
alter table public.auth_attempt_limits enable row level security;
revoke all on public.auth_attempt_limits from public,anon,authenticated;
grant select,insert,update,delete on public.auth_attempt_limits to service_role;
create index if not exists auth_attempt_limits_expiry on public.auth_attempt_limits(expires_at);
create or replace function public.reserve_auth_attempt(p_environment text,p_scope text,p_identity text,p_ip text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare k text; n integer; expiry timestamptz; lim integer; wait_seconds integer := 0; t timestamptz := clock_timestamp();
begin
 if p_environment not in ('production','preview','local') or p_scope not in ('login','mfa','step_up','enroll') or p_identity is null then raise exception 'Invalid bucket'; end if;
 -- Consistent lock order; reserve before calling Auth, including concurrent requests.
 for k in select unnest(array['account:' || p_identity, case when p_ip is not null then 'ip:' || p_ip end]) order by 1 loop
  if k is null then continue; end if;
  lim := case when k like 'ip:%' then 30 else 5 end;
  insert into public.auth_attempt_limits as a(environment,scope,bucket,attempts,expires_at)
  values(p_environment,p_scope,k,1,t+interval '15 minutes')
  on conflict(environment,scope,bucket) do update set
   attempts=case when a.expires_at<=t then 1 else least(a.attempts+1,31) end,
   expires_at=case when a.expires_at<=t then t+interval '15 minutes' else a.expires_at end
  returning attempts,expires_at into n,expiry;
  if n>lim then wait_seconds:=greatest(wait_seconds,ceil(extract(epoch from expiry-t))::integer,1); end if;
 end loop;
 return wait_seconds;
end; $$;
revoke all on function public.reserve_auth_attempt(text,text,text,text) from public,anon,authenticated;
grant execute on function public.reserve_auth_attempt(text,text,text,text) to service_role;
