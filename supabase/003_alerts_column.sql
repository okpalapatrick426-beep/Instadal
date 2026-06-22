-- Migration: add last_alert_at to orders for stale alert throttling
alter table orders
  add column if not exists last_alert_at timestamptz;

-- Also add picked_up_at and delivered_at if not already present
alter table orders
  add column if not exists picked_up_at timestamptz;

alter table orders
  add column if not exists delivered_at timestamptz;
