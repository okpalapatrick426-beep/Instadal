-- Migration 005: WhatsApp Bot support
-- Run in Supabase SQL editor

-- Store incoming WhatsApp message logs for analytics
create table if not exists wa_message_logs (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null,
  role        text,             -- 'customer' | 'vendor' | 'admin'
  direction   text not null,    -- 'inbound' | 'outbound'
  message     text,
  created_at  timestamptz not null default now()
);

create index if not exists wa_logs_phone_idx on wa_message_logs(phone);
create index if not exists wa_logs_created_idx on wa_message_logs(created_at);

-- RLS: service role only
alter table wa_message_logs enable row level security;
create policy "service role only" on wa_message_logs
  using (false) with check (false);
