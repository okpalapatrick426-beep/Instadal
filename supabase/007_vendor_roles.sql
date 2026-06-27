-- Migration 007: Vendor Sub-Role System
-- Allows store owners to create access codes for staff
-- Roles: owner (full), receptionist (orders only), finance (payouts only), manager (orders + products)

create table if not exists vendor_staff (
  id          uuid primary key default gen_random_uuid(),
  vendor_id   uuid not null references vendors(id) on delete cascade,
  name        text not null,
  role        text not null check (role in ('owner','manager','receptionist','finance')),
  access_code text not null unique,
  is_active   boolean default true,
  created_at  timestamptz default now()
);

create index if not exists vendor_staff_code_idx on vendor_staff(access_code);
create index if not exists vendor_staff_vendor_idx on vendor_staff(vendor_id);

alter table vendor_staff enable row level security;
create policy "service role only" on vendor_staff using (false) with check (false);

-- Permissions per role:
-- owner:        everything (same as existing merchant session)
-- manager:      orders + products, NO payouts/financials
-- receptionist: orders only (confirm, ready) — NO products, NO financials
-- finance:      payouts + stats only — NO orders, NO products
