-- Migration 010: Scheduled orders table
create table if not exists scheduled_orders (
  id             uuid primary key default gen_random_uuid(),
  session_id     text,
  city           text,
  customer_phone text,
  vendor_id      uuid references vendors(id) on delete set null,
  items          jsonb default '[]',
  scheduled_time text not null,
  status         text default 'pending' check (status in ('pending','confirmed','cancelled','converted')),
  order_id       uuid references orders(id) on delete set null,
  created_at     timestamptz default now()
);

create index if not exists sched_orders_phone_idx on scheduled_orders(customer_phone);
create index if not exists sched_orders_status_idx on scheduled_orders(status);
create index if not exists sched_orders_vendor_idx on scheduled_orders(vendor_id);

alter table scheduled_orders enable row level security;
create policy "service role only" on scheduled_orders using (false) with check (false);
