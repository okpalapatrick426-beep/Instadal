-- Migration 008: City-specific banners + delivery fee income tracking

-- Add city_zone to banners (null = show in all cities)
alter table banners add column if not exists city_zone text default null;
create index if not exists banners_city_zone_idx on banners(city_zone);

-- Add delivery_fee to orders if not already there (for income tracking)
alter table orders add column if not exists delivery_fee numeric(10,2) default 0;

-- Track per-vendor payout percentage at time of order (never changes later)
alter table order_slices add column if not exists payout_percentage numeric(5,2) default 70;

-- Visitor tracking: add fingerprint_id for unique device tracking
alter table analytics_events add column if not exists fingerprint_id text default null;
alter table analytics_events add column if not exists country text default null;
alter table analytics_events add column if not exists region text default null;
alter table analytics_events add column if not exists phone_number text default null;

create index if not exists analytics_fingerprint_idx on analytics_events(fingerprint_id);
create index if not exists analytics_session_city_idx on analytics_events(session_id, city);
