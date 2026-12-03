-- Apply to the isolated Preview environment before deploying the revised Lot G code.
begin;

-- Application tables are reserved for the server, with a scoped membership read for sign-in.
do $$
declare
  table_name text;
  column_names text;
begin
  foreach table_name in array array[
    'admin_users', 'monitored_sites', 'site_assignments',
    'project_journal', 'security_devices', 'security_events', 'security_alert_limits',
    'auth_attempt_limits', 'security_sessions'
  ] loop
    if to_regclass(format('public.%I', table_name)) is null then
      -- Optional modules keep their own install scripts.
      if table_name in ('security_alert_limits', 'auth_attempt_limits', 'security_sessions') then
        continue;
      end if;
      raise exception 'Required table public.% is missing', table_name;
    end if;
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all privileges on table public.%I from public, anon, authenticated', table_name);
    select string_agg(quote_ident(attname), ', ' order by attnum) into column_names
      from pg_attribute where attrelid = to_regclass(format('public.%I', table_name))
        and attnum > 0 and not attisdropped;
    execute format('revoke all privileges (%s) on table public.%I from public, anon, authenticated', column_names, table_name);
    execute format('grant select, insert, update, delete on table public.%I to service_role', table_name);
  end loop;
end $$;

-- Preserve the existing sign-in and shared access check, limited to the user's own membership.
grant select (user_id, role, active) on public.admin_users to authenticated;
drop policy if exists "Admins can read own membership" on public.admin_users;
create policy "Admins can read own membership" on public.admin_users
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.replace_site_assignments(p_owner_id uuid, p_site_id uuid, p_user_ids uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
declare eligible integer;
begin
  perform 1 from public.admin_users where user_id = p_owner_id and role = 'owner' and active for share;
  if not found then raise exception using errcode = 'SG001', message = 'Account not authorized'; end if;

  -- Validate the complete selection before replacing any assignments.
  select count(*) into eligible from (
    select u.user_id from public.admin_users u
      where u.user_id = any(p_user_ids) and u.role = 'admin' and u.active
      order by u.user_id for share
  ) members;
  if p_user_ids is null or cardinality(p_user_ids) > 100 or eligible <> cardinality(p_user_ids) then
    raise exception using errcode = 'SG004', message = 'Invalid administrators';
  end if;

  perform 1 from public.monitored_sites where id = p_site_id for update;
  if not found then raise exception using errcode = 'SG005', message = 'Site not found'; end if;

  delete from public.site_assignments where site_id = p_site_id and not (user_id = any(p_user_ids));
  insert into public.site_assignments (site_id, user_id)
    select p_site_id, user_id from unnest(p_user_ids) as input(user_id)
    on conflict (site_id, user_id) do nothing;
end $$;

revoke all on function public.replace_site_assignments(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.replace_site_assignments(uuid, uuid, uuid[]) to service_role;

commit;
