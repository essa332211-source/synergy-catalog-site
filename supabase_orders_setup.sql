-- Synergy Catalog: order-history sync table
-- Run once in Supabase Dashboard > SQL Editor.
-- Orders contain customer data, so anon can ONLY insert a storefront
-- order (customers pressing send on the site) and can never read, update
-- or delete. Only authenticated admins listed in public.catalog_admins
-- can read/write the history.
-- No service_role or secret key is required in the browser; the offline
-- file and admin panel use the publishable/anon key plus the admin login,
-- and row level security below is what protects the data.

create table if not exists public.orders (
  id text primary key,
  created_at timestamptz not null default now(),
  customer_name text,
  customer_phone text,
  notes text,
  lines jsonb not null default '[]'::jsonb,
  total_usd numeric not null default 0,
  total_syp numeric not null default 0,
  exchange_rate numeric,
  source text,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

-- If the table was created by an earlier version of this file, make sure
-- the tombstone column exists so deletions can propagate between devices.
alter table public.orders
  add column if not exists deleted boolean not null default false;

create index if not exists orders_created_at_idx
  on public.orders (created_at desc);

alter table public.orders enable row level security;

drop policy if exists "Admins can read orders" on public.orders;
create policy "Admins can read orders"
  on public.orders for select to authenticated
  using (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

drop policy if exists "Admins can insert orders" on public.orders;
create policy "Admins can insert orders"
  on public.orders for insert to authenticated
  with check (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

drop policy if exists "Admins can update orders" on public.orders;
create policy "Admins can update orders"
  on public.orders for update to authenticated
  using (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

drop policy if exists "Admins can delete orders" on public.orders;
create policy "Admins can delete orders"
  on public.orders for delete to authenticated
  using (exists (select 1 from public.catalog_admins a where a.user_id = auth.uid()));

-- Sane-value constraints for every writer (admin sync included).
-- Added via DO blocks so re-running this file stays idempotent.
do $$ begin
  alter table public.orders add constraint orders_source_check
    check (source is null or source in ('storefront', 'offline'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_customer_name_len
    check (customer_name is null or char_length(customer_name) <= 120);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_customer_phone_len
    check (customer_phone is null or char_length(customer_phone) <= 40);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_notes_len
    check (notes is null or char_length(notes) <= 500);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_lines_shape
    check (jsonb_typeof(lines) = 'array'
      and jsonb_array_length(lines) between 1 and 500
      and pg_column_size(lines) <= 65536);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_totals_sane
    check (total_usd >= 0 and total_usd <= 1000000
      and total_syp >= 0 and total_syp <= 10000000000
      and (exchange_rate is null
        or (exchange_rate >= 1 and exchange_rate <= 1000000)));
exception when duplicate_object then null; end $$;

-- Customers on the storefront: INSERT only, tightly checked.
-- No anon select/update/delete policy exists, so the history itself
-- stays private to admins. The created_at window lives here (not as a
-- table constraint) because offline orders may legitimately sync days
-- after they were taken.
drop policy if exists "Storefront customers can insert orders" on public.orders;
create policy "Storefront customers can insert orders"
  on public.orders for insert to anon
  with check (
    source = 'storefront'
    and deleted = false
    and created_by is null
    and created_at >= now() - interval '1 day'
    and created_at <= now() + interval '1 day'
    and (customer_name is null or char_length(customer_name) <= 120)
    and (customer_phone is null or char_length(customer_phone) <= 40)
    and (notes is null or char_length(notes) <= 500)
    and jsonb_typeof(lines) = 'array'
    and jsonb_array_length(lines) between 1 and 500
    and pg_column_size(lines) <= 65536
    and total_usd >= 0 and total_usd <= 1000000
    and total_syp >= 0 and total_syp <= 10000000000
  );

grant select, insert, update, delete on public.orders to authenticated;
revoke all on public.orders from anon;
grant insert on public.orders to anon;

-- Verify (four admin policies + one anon INSERT-only policy):
-- select policyname, roles, cmd from pg_policies
-- where schemaname = 'public' and tablename = 'orders';
