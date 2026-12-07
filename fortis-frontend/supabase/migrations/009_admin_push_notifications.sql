-- Admin Web Push subscriptions + durable push outbox for paid-order alerts.
-- Service role only (no anon/authenticated grants). ADMIN_EMAILS is enforced in app code.

create table if not exists public.admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Denormalized allowlist email; delivery re-checks ADMIN_EMAILS against this value.
  admin_email text not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  enabled boolean not null default true,
  revoked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_push_subscriptions_endpoint_unique unique (endpoint)
);

create index if not exists admin_push_subscriptions_user_idx
  on public.admin_push_subscriptions (user_id)
  where enabled = true and revoked_at is null;

create table if not exists public.push_outbox (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  subscription_id uuid not null
    references public.admin_push_subscriptions (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  template text not null default 'order_paid',
  title text not null,
  body text not null,
  target_path text not null,
  tag text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_outbox_pending_idx
  on public.push_outbox (status, scheduled_at)
  where status in ('pending', 'failed');

alter table public.admin_push_subscriptions enable row level security;
alter table public.push_outbox enable row level security;

revoke all on table public.admin_push_subscriptions from anon, authenticated;
revoke all on table public.push_outbox from anon, authenticated;

notify pgrst, 'reload schema';
