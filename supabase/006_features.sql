-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 006: Full feature expansion
-- Run in Supabase SQL editor (safe — all use IF NOT EXISTS)
-- ─────────────────────────────────────────────────────────────────────────────

-- ── ORDER RATINGS ────────────────────────────────────────────────────────────
create table if not exists order_ratings (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid references orders(id) on delete cascade,
  vendor_id         uuid references vendors(id) on delete set null,
  rider_id          uuid references riders(id)  on delete set null,
  product_id        uuid,
  food_rating       smallint check (food_rating between 1 and 5),
  delivery_rating   smallint check (delivery_rating between 1 and 5),
  comment           text,
  customer_phone    text,
  created_at        timestamptz not null default now()
);
create index if not exists ratings_vendor_idx on order_ratings(vendor_id);
create index if not exists ratings_order_idx  on order_ratings(order_id);
alter table order_ratings enable row level security;
create policy "service role only" on order_ratings using (false) with check (false);

-- Add rating columns to vendors
alter table vendors add column if not exists avg_rating   numeric(3,1) default 0;
alter table vendors add column if not exists rating_count integer      default 0;

-- ── REFERRALS ─────────────────────────────────────────────────────────────────
create table if not exists referrals (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null unique,
  code        text not null unique,
  uses        integer not null default 0,
  earnings    integer not null default 0,  -- in NGN
  created_at  timestamptz not null default now()
);
create index if not exists referrals_code_idx  on referrals(code);
create index if not exists referrals_phone_idx on referrals(phone);
alter table referrals enable row level security;
create policy "service role only" on referrals using (false) with check (false);

create table if not exists referral_uses (
  id              uuid primary key default gen_random_uuid(),
  referrer_phone  text not null,
  referee_phone   text not null unique,  -- each person can only use one referral
  order_id        uuid references orders(id) on delete set null,
  discount_ngn    integer not null default 200,
  created_at      timestamptz not null default now()
);
alter table referral_uses enable row level security;
create policy "service role only" on referral_uses using (false) with check (false);

-- ── DELIVERY TRACKING (realtime) ──────────────────────────────────────────────
-- orders already has status; add granular tracking timestamps
alter table orders add column if not exists confirmed_at     timestamptz;
alter table orders add column if not exists ready_at         timestamptz;
alter table orders add column if not exists dispatched_at    timestamptz;

-- ── PERSONALIZATION ───────────────────────────────────────────────────────────
-- Customer profiles (auto-created on first order)
create table if not exists customer_profiles (
  id              uuid primary key default gen_random_uuid(),
  phone           text not null unique,
  name            text,
  email           text,
  saved_address   text,
  saved_city      text,
  total_orders    integer not null default 0,
  total_spend     numeric not null default 0,
  last_order_at   timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists profiles_phone_idx on customer_profiles(phone);
alter table customer_profiles enable row level security;
create policy "service role only" on customer_profiles using (false) with check (false);

-- ── GROUP ORDERS ──────────────────────────────────────────────────────────────
create table if not exists group_orders (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,           -- short join code e.g. GRP-A3F2
  host_phone  text not null,
  city        text,
  status      text not null default 'open',   -- open | locked | paid | cancelled
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists group_order_items (
  id              uuid primary key default gen_random_uuid(),
  group_order_id  uuid references group_orders(id) on delete cascade,
  member_phone    text not null,
  member_name     text,
  items           jsonb not null default '[]',
  subtotal        numeric not null default 0,
  added_at        timestamptz not null default now()
);
alter table group_orders      enable row level security;
alter table group_order_items enable row level security;
create policy "service role only" on group_orders      using (false) with check (false);
create policy "service role only" on group_order_items using (false) with check (false);

-- ── ERRAND SYSTEM ─────────────────────────────────────────────────────────────
create table if not exists errands (
  id              uuid primary key default gen_random_uuid(),
  customer_phone  text not null,
  customer_name   text,
  description     text not null,     -- "pick up my charger from room 4B"
  pickup_address  text not null,
  dropoff_address text not null,
  city            text,
  status          text not null default 'pending',
  rider_id        uuid references riders(id) on delete set null,
  fee_ngn         integer,
  created_at      timestamptz not null default now()
);
create index if not exists errands_status_idx on errands(status);
alter table errands enable row level security;
create policy "service role only" on errands using (false) with check (false);

-- ── DEMAND INTELLIGENCE ───────────────────────────────────────────────────────
-- search_events already partially tracked via analytics_events
-- Add product_id to analytics_events for richer product-level tracking
alter table analytics_events add column if not exists product_id   text;
alter table analytics_events add column if not exists vendor_id    text;
alter table analytics_events add column if not exists order_amount numeric;

-- ── Enable Supabase Realtime on key tables ────────────────────────────────────
-- Run these in Supabase Dashboard → Database → Replication:
--   ✓ orders
--   ✓ order_slices
--   ✓ notifications
-- (Cannot be done via SQL migration — must be done in dashboard)

-- ── Indexes for trending + personalization queries ────────────────────────────
create index if not exists orders_city_created_idx   on orders(city, created_at desc);
create index if not exists orders_phone_created_idx  on orders(customer_phone, created_at desc);
create index if not exists orders_status_created_idx on orders(status, created_at desc);
