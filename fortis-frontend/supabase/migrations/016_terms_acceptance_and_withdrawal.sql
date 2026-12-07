-- Persist checkout terms acceptance and durable withdrawal notices (ZVPot-1 / ZVPot-1A).

alter table public.orders
  add column if not exists terms_version text,
  add column if not exists terms_accepted_at timestamptz;

comment on column public.orders.terms_version is
  'Published CONSUMER_TERMS_VERSION accepted at checkout (e.g. 2026-12-07).';
comment on column public.orders.terms_accepted_at is
  'When the shopper accepted the published terms at checkout.';

create table if not exists public.withdrawal_notices (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  order_number text,
  order_or_receipt_date text,
  consumer_address text,
  message text,
  status text not null default 'received'
    check (status in ('received', 'acknowledged', 'closed', 'spam')),
  dedupe_key text not null unique,
  submitted_at timestamptz not null default now(),
  ack_email_dedupe_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists withdrawal_notices_submitted_idx
  on public.withdrawal_notices (submitted_at desc);

alter table public.withdrawal_notices enable row level security;

revoke all on table public.withdrawal_notices from public, anon, authenticated;
grant select, insert, update, delete on table public.withdrawal_notices to service_role;
