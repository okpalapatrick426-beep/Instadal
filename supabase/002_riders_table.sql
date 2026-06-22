-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: riders table
-- Run in Supabase SQL editor
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists riders (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  phone       text not null unique,
  pin         text not null,        -- bcrypt hash of 4-digit PIN
  zone        text,                 -- city they operate in e.g. 'Awka'
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Add rider_id column to orders table
alter table orders
  add column if not exists rider_id uuid references riders(id);

create index if not exists orders_rider_id_idx on orders(rider_id);

-- RLS: service role only (all access via API routes)
alter table riders enable row level security;
create policy "service role only" on riders
  using (false) with check (false);

-- Enable Realtime on orders (if not already done)
-- Supabase dashboard → Database → Replication → orders ✓
