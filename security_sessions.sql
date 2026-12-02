-- Preview first. Requires admin_users, security_devices and security_events.
begin;

create table if not exists public.security_sessions (
  id uuid primary key default gen_random_uuid(),
  auth_session_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null check (environment in ('preview', 'production')),
  device_hash text check (device_hash ~ '^[0-9a-f]{64}$'),
  browser text not null check (length(browser) between 1 and 80),
  created_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  end_reason text,
  unique (environment, auth_session_id)
);

create index if not exists security_sessions_user_idx
  on public.security_sessions (user_id, environment, created_at desc) where revoked_at is null;
create index if not exists security_sessions_device_idx
  on public.security_sessions (user_id, environment, device_hash) where revoked_at is null;

alter table public.security_sessions enable row level security;
revoke all on public.security_sessions from public, anon, authenticated;

create or replace function public.start_security_session(
  p_auth_session_id uuid, p_user_id uuid, p_environment text, p_device_hash text, p_browser text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  device_status text;
  new_id uuid;
begin
  -- Serialize registration with account deactivation and global logout.
  perform 1 from public.admin_users where user_id = p_user_id and active for share;
  if not found then return false; end if;

  if not exists (select 1 from auth.sessions a where a.id = p_auth_session_id and a.user_id = p_user_id) then
    return false;
  end if;

  if p_device_hash is not null then
    select status into device_status from public.security_devices
      where user_id = p_user_id and environment = p_environment and token_hash = p_device_hash
      for share;
    if device_status in ('denied', 'revoked') then return false; end if;
  end if;

  insert into public.security_sessions (auth_session_id, user_id, environment, device_hash, browser)
    values (p_auth_session_id, p_user_id, p_environment, p_device_hash, p_browser)
    on conflict (environment, auth_session_id) do nothing returning id into new_id;
  if not found then return false; end if;

  insert into public.security_events (event_type, actor_user_id, details)
    values ('session_started', p_user_id, jsonb_build_object('environment', p_environment, 'sessionId', new_id));
  return true;
end;
$$;

-- One conditional UPDATE records actual activity without reviving expired sessions.
create or replace function public.check_security_session(
  p_auth_session_id uuid, p_user_id uuid, p_environment text, p_device_hash text,
  p_require_device boolean, p_touch boolean
) returns table (id uuid, device_approved boolean)
language plpgsql security definer set search_path = '' as $$
declare
  current_session public.security_sessions%rowtype;
  checked_at timestamptz := clock_timestamp();
  device_status text;
  reason text;
begin
  select s.* into current_session from public.security_sessions s
    where s.auth_session_id = p_auth_session_id and s.user_id = p_user_id and s.environment = p_environment
      and s.device_hash is not distinct from p_device_hash and s.revoked_at is null;
  if not found or (p_require_device and p_device_hash is null) then return; end if;

  if not exists (select 1 from public.admin_users where user_id = p_user_id and active) then
    return;
  end if;

  if p_device_hash is not null then
    select status into device_status from public.security_devices
      where user_id = p_user_id and environment = p_environment and token_hash = p_device_hash;
    if device_status in ('denied', 'revoked') then return; end if;
  end if;
  device_approved := not p_require_device or coalesce(device_status = 'approved', false);

  if not exists (select 1 from auth.sessions a where a.id = p_auth_session_id and a.user_id = p_user_id) then
    reason := 'auth_ended';
  elsif current_session.created_at <= checked_at - interval '8 hours' then
    reason := 'max_duration';
  elsif current_session.last_seen_at <= checked_at - interval '30 minutes' then
    reason := 'inactive';
  end if;

  if reason is not null then
    update public.security_sessions s set revoked_at = checked_at, end_reason = reason
      where s.id = current_session.id and s.revoked_at is null
        and (reason <> 'inactive' or s.last_seen_at <= checked_at - interval '30 minutes');
    return;
  end if;

  if p_touch and device_approved then
    update public.security_sessions s set last_seen_at = clock_timestamp()
      where s.id = current_session.id and s.revoked_at is null
        and s.created_at > clock_timestamp() - interval '8 hours'
        and s.last_seen_at > clock_timestamp() - interval '30 minutes';
    if not found then return; end if;
  end if;

  id := current_session.id;
  return next;
end;
$$;

create or replace function public.list_security_sessions(p_user_id uuid, p_environment text)
returns table (id uuid, browser text, created_at timestamptz, last_seen_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.browser, s.created_at, s.last_seen_at
    from public.security_sessions s
    join auth.sessions a on a.id = s.auth_session_id and a.user_id = s.user_id
    left join public.security_devices d
      on d.user_id = s.user_id and d.environment = s.environment and d.token_hash = s.device_hash
    where s.user_id = p_user_id and s.environment = p_environment and s.revoked_at is null
      and s.created_at > statement_timestamp() - interval '8 hours'
      and s.last_seen_at > statement_timestamp() - interval '30 minutes'
      and (s.device_hash is null or d.status = 'approved')
    order by s.created_at desc;
$$;

create or replace function public.end_security_sessions(
  p_user_id uuid, p_environment text, p_current_id uuid, p_target_id uuid, p_reason text
) returns integer language plpgsql security definer set search_path = '' as $$
declare affected integer;
begin
  if p_reason is null or p_current_id is null
    or p_reason not in ('signed_out', 'remote', 'global')
    or (p_reason = 'remote' and (p_target_id is null or p_target_id = p_current_id))
    or (p_reason <> 'remote' and p_target_id is not null) then
    return 0;
  end if;

  if p_reason <> 'signed_out' then
    perform 1 from public.admin_users where user_id = p_user_id and active for update;
    if not found then return 0; end if;
    perform 1 from public.security_sessions
      where id = p_current_id and user_id = p_user_id and environment = p_environment
        and revoked_at is null and created_at > clock_timestamp() - interval '8 hours'
        and last_seen_at > clock_timestamp() - interval '30 minutes'
      for update;
    if not found then return 0; end if;
  end if;

  update public.security_sessions s set revoked_at = clock_timestamp(), end_reason = p_reason
    where s.user_id = p_user_id and s.environment = p_environment and s.revoked_at is null
      and (
        p_reason = 'global'
        or (p_reason = 'signed_out' and s.auth_session_id = p_current_id)
        or (p_reason = 'remote' and s.id = p_target_id)
      );
  get diagnostics affected = row_count;
  return affected;
end;
$$;

-- Also covers administrative changes made directly in Supabase.
create or replace function public.end_sessions_for_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.security_sessions set revoked_at = clock_timestamp(), end_reason = 'account_disabled'
    where user_id = old.user_id and revoked_at is null;
  return null;
end;
$$;

drop trigger if exists end_sessions_on_account_disable on public.admin_users;
create trigger end_sessions_on_account_disable after update of active on public.admin_users
  for each row when (old.active and not new.active) execute function public.end_sessions_for_account();
drop trigger if exists end_sessions_on_account_delete on public.admin_users;
create trigger end_sessions_on_account_delete after delete on public.admin_users
  for each row execute function public.end_sessions_for_account();

create or replace function public.end_sessions_for_device()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.security_sessions set revoked_at = clock_timestamp(), end_reason = 'device_removed'
    where user_id = old.user_id and environment = old.environment and device_hash = old.token_hash
      and revoked_at is null;
  return null;
end;
$$;

drop trigger if exists end_sessions_on_device_disable on public.security_devices;
create trigger end_sessions_on_device_disable after update of status on public.security_devices
  for each row when (old.status is distinct from new.status and (old.status = 'approved' or new.status in ('denied', 'revoked')))
  execute function public.end_sessions_for_device();
drop trigger if exists end_sessions_on_device_delete on public.security_devices;
create trigger end_sessions_on_device_delete after delete on public.security_devices
  for each row execute function public.end_sessions_for_device();

create or replace function public.log_security_session_end()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Deleting the Auth account can cascade through admin_users before these rows.
  if not exists (select 1 from auth.users where id = new.user_id) then return null; end if;

  insert into public.security_events (event_type, actor_user_id, subject_user_id, details)
    values (
      case when new.end_reason in ('inactive', 'max_duration') then 'session_expired' else 'session_ended' end,
      case when new.end_reason in ('account_disabled', 'device_removed', 'auth_ended') then null else new.user_id end,
      new.user_id,
      jsonb_build_object('environment', new.environment, 'sessionId', new.id, 'reason', new.end_reason)
    );
  return null;
end;
$$;

drop trigger if exists log_security_session_end on public.security_sessions;
create trigger log_security_session_end after update of revoked_at on public.security_sessions
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function public.log_security_session_end();

revoke all on function public.start_security_session(uuid, uuid, text, text, text),
  public.check_security_session(uuid, uuid, text, text, boolean, boolean),
  public.list_security_sessions(uuid, text),
  public.end_security_sessions(uuid, text, uuid, uuid, text),
  public.end_sessions_for_account(), public.end_sessions_for_device(),
  public.log_security_session_end() from public, anon, authenticated;
grant execute on function public.start_security_session(uuid, uuid, text, text, text),
  public.check_security_session(uuid, uuid, text, text, boolean, boolean),
  public.list_security_sessions(uuid, text),
  public.end_security_sessions(uuid, text, uuid, uuid, text) to service_role;

commit;
