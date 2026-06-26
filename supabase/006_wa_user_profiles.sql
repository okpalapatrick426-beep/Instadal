-- Migration 006: WhatsApp User Profiles (personalization memory)
-- Run in Supabase SQL editor

create table if not exists wa_user_profiles (
  id            uuid primary key default gen_random_uuid(),
  phone         text not null unique,
  display_name  text,
  preferred_city text,
  last_order_name text,
  last_vendor_name text,
  last_order_at timestamptz,
  total_orders  int default 0,
  updated_at    timestamptz default now()
);

create index if not exists wa_profiles_phone_idx on wa_user_profiles(phone);

-- Add rating column to orders if not exists
alter table orders add column if not exists rating int check (rating >= 1 and rating <= 5);

-- RLS: service role only
alter table wa_user_profiles enable row level security;
create policy "service role only" on wa_user_profiles
  using (false) with check (false);
