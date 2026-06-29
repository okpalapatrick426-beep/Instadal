-- Migration 009: Dal chat logs table (was missing — caused 500 on every Dal request)

create table if not exists dal_chat_logs (
  id            uuid primary key default gen_random_uuid(),
  session_id    text not null,
  city          text,
  role          text not null check (role in ('user', 'assistant')),
  content       text,
  led_to_order  boolean default false,
  created_at    timestamptz default now()
);

create index if not exists dal_logs_session_idx on dal_chat_logs(session_id);
create index if not exists dal_logs_city_idx on dal_chat_logs(city);
create index if not exists dal_logs_created_idx on dal_chat_logs(created_at);

alter table dal_chat_logs enable row level security;
create policy "service role only" on dal_chat_logs using (false) with check (false);
