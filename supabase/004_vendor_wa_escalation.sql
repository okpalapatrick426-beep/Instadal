-- Migration 004: vendor WhatsApp escalation support
-- Run in Supabase SQL editor

-- Track when admin pushed an order (for vendor silence timer)
alter table orders
  add column if not exists pushed_at timestamptz;

-- Store per-vendor CallMeBot API key (vendor registers once with CallMeBot,
-- admin saves their key here so push route can send auto WA messages)
alter table vendors
  add column if not exists callmebot_apikey text;

-- Store pending WA deep-link on order_slice for admin to tap on orders page
-- when vendor has no callmebot_apikey yet (manual forward fallback)
alter table order_slices
  add column if not exists pending_vendor_wa_link text;

-- Index for faster stale-order queries
create index if not exists orders_pushed_at_idx on orders(pushed_at)
  where status = 'processing';
