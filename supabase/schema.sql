-- Optional Supabase Schema for Static Hosting (Vercel / Netlify) + Supabase Cloud Sync
-- Run this once in your Supabase SQL Editor if you choose "Supabase Cloud" mode in Settings.

create table if not exists public.kirana_products (
  shop_code text not null,
  id text not null,
  data jsonb not null,
  updated_at bigint not null,
  primary key (shop_code, id)
);

create table if not exists public.kirana_bills (
  shop_code text not null,
  id text not null,
  data jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (shop_code, id)
);

create table if not exists public.kirana_customers (
  shop_code text not null,
  id text not null,
  data jsonb not null,
  updated_at bigint not null,
  primary key (shop_code, id)
);

create table if not exists public.kirana_khata_payments (
  shop_code text not null,
  id text not null,
  data jsonb not null,
  created_at bigint not null,
  primary key (shop_code, id)
);

create table if not exists public.kirana_pending_payments (
  shop_code text not null,
  id text not null,
  data jsonb not null,
  updated_at bigint not null,
  primary key (shop_code, id)
);

create table if not exists public.kirana_expenses (
  shop_code text not null,
  id text not null,
  data jsonb not null,
  updated_at bigint not null,
  primary key (shop_code, id)
);

create table if not exists public.kirana_settings (
  shop_code text primary key,
  data jsonb not null,
  updated_at bigint not null
);

alter table public.kirana_products enable row level security;
alter table public.kirana_bills enable row level security;
alter table public.kirana_customers enable row level security;
alter table public.kirana_khata_payments enable row level security;
alter table public.kirana_pending_payments enable row level security;
alter table public.kirana_expenses enable row level security;
alter table public.kirana_settings enable row level security;

-- Shop-code scoped access policies (for production, replace with Supabase Auth or signed shop token)
create policy "shop_products_all" on public.kirana_products for all using (true) with check (true);
create policy "shop_bills_all" on public.kirana_bills for all using (true) with check (true);
create policy "shop_customers_all" on public.kirana_customers for all using (true) with check (true);
create policy "shop_payments_all" on public.kirana_khata_payments for all using (true) with check (true);
create policy "shop_pending_all" on public.kirana_pending_payments for all using (true) with check (true);
create policy "shop_expenses_all" on public.kirana_expenses for all using (true) with check (true);
create policy "shop_settings_all" on public.kirana_settings for all using (true) with check (true);

alter publication supabase_realtime add table public.kirana_products;
alter publication supabase_realtime add table public.kirana_bills;
alter publication supabase_realtime add table public.kirana_customers;
alter publication supabase_realtime add table public.kirana_khata_payments;
alter publication supabase_realtime add table public.kirana_pending_payments;
alter publication supabase_realtime add table public.kirana_expenses;
