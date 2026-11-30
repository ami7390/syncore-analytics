alter table public.admin_users add column if not exists updated_at timestamptz default now();
notify pgrst, 'reload schema';
