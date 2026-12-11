-- Synergy Catalog: Supabase setup
-- Run in Supabase Dashboard > SQL Editor.
-- No service_role or secret key is required in the browser.

create extension if not exists pgcrypto;

create table if not exists public.catalog_state (
  id text primary key default 'main' check (id = 'main'),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table if not exists public.catalog_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.catalog_state enable row level security;
alter table public.catalog_admins enable row level security;

drop policy if exists "Public can read catalog" on public.catalog_state;
create policy "Public can read catalog"
  on public.catalog_state for select to anon, authenticated using (true);

drop policy if exists "Admins can insert catalog" on public.catalog_state;
create policy "Admins can insert catalog"
  on public.catalog_state for insert to authenticated
  with check (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

drop policy if exists "Admins can update catalog" on public.catalog_state;
create policy "Admins can update catalog"
  on public.catalog_state for update to authenticated
  using (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

drop policy if exists "Admins can delete catalog" on public.catalog_state;
create policy "Admins can delete catalog"
  on public.catalog_state for delete to authenticated
  using (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

drop policy if exists "Admins can read own admin row" on public.catalog_admins;
create policy "Admins can read own admin row"
  on public.catalog_admins for select to authenticated
  using (user_id = auth.uid());

insert into storage.buckets (id, name, public)
values ('synergy-catalog', 'synergy-catalog', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can view synergy catalog images" on storage.objects;
create policy "Public can view synergy catalog images"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'synergy-catalog');

drop policy if exists "Admins can upload synergy catalog images" on storage.objects;
create policy "Admins can upload synergy catalog images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'synergy-catalog' and exists (
    select 1 from public.catalog_admins a where a.user_id = auth.uid()
  ));

drop policy if exists "Admins can update synergy catalog images" on storage.objects;
create policy "Admins can update synergy catalog images"
  on storage.objects for update to authenticated
  using (bucket_id = 'synergy-catalog' and exists (
    select 1 from public.catalog_admins a where a.user_id = auth.uid()
  ))
  with check (bucket_id = 'synergy-catalog' and exists (
    select 1 from public.catalog_admins a where a.user_id = auth.uid()
  ));

drop policy if exists "Admins can delete synergy catalog images" on storage.objects;
create policy "Admins can delete synergy catalog images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'synergy-catalog' and exists (
    select 1 from public.catalog_admins a where a.user_id = auth.uid()
  ));

grant select on public.catalog_state to anon, authenticated;
grant insert, update, delete on public.catalog_state to authenticated;
grant select on public.catalog_admins to authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;

-- Admin account requested by the site owner.
-- This inserts the admin automatically if this email already exists in auth.users.
insert into public.catalog_admins (user_id)
select id from auth.users
where lower(email) = lower('essa332211@gmail.com')
on conflict (user_id) do nothing;

-- After creating the admin user in Authentication > Users, run separately:
-- Replace the email with the exact email of the admin account.
-- insert into public.catalog_admins (user_id)
-- select id from auth.users where lower(email) = lower('YOUR-ADMIN-EMAIL@example.com')
-- on conflict (user_id) do nothing;

-- Verify the allow-list:
-- select u.email, a.user_id
-- from public.catalog_admins a join auth.users u on u.id = a.user_id;
