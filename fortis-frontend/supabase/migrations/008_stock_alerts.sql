-- =============================================================================
-- 008_stock_alerts.sql
-- Back-in-stock email subscriptions + notification job queue.
-- Additive / idempotent. Emails are never sent from DB triggers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Subscriptions (exact variant)
-- -----------------------------------------------------------------------------
create table if not exists public.stock_alert_subscriptions (
  id uuid primary key default gen_random_uuid(),
  variant_id text not null,
  product_slug text not null,
  email text not null,
  user_id uuid references auth.users (id) on delete set null,
  status text not null
    check (status in ('pending_confirmation', 'active', 'notified', 'cancelled')),
  confirm_token_hash text,
  confirm_expires_at timestamptz,
  cancel_token_hash text not null,
  confirmed_at timestamptz,
  notified_at timestamptz,
  cancelled_at timestamptz,
  outbox_dedupe_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_alert_email_lower check (email = lower(email))
);

create unique index if not exists stock_alert_active_email_variant_uidx
  on public.stock_alert_subscriptions (email, variant_id)
  where status in ('pending_confirmation', 'active');

create index if not exists stock_alert_variant_status_idx
  on public.stock_alert_subscriptions (variant_id, status);

create index if not exists stock_alert_user_idx
  on public.stock_alert_subscriptions (user_id)
  where user_id is not null;

create index if not exists stock_alert_cancel_hash_idx
  on public.stock_alert_subscriptions (cancel_token_hash);

create index if not exists stock_alert_confirm_hash_idx
  on public.stock_alert_subscriptions (confirm_token_hash)
  where confirm_token_hash is not null;

-- -----------------------------------------------------------------------------
-- Notification jobs (queued processing + reconciliation)
-- -----------------------------------------------------------------------------
create table if not exists public.stock_alert_jobs (
  id uuid primary key default gen_random_uuid(),
  variant_id text not null,
  reason text not null
    check (reason in ('restock', 'reconcile', 'confirm_available')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'done', 'failed')),
  attempts integer not null default 0,
  dedupe_key text not null unique,
  last_error text,
  claimed_at timestamptz,
  completed_at timestamptz,
  scheduled_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stock_alert_jobs_pending_idx
  on public.stock_alert_jobs (status, scheduled_at)
  where status in ('pending', 'failed');

-- -----------------------------------------------------------------------------
-- RLS: no public access — service role / server only
-- -----------------------------------------------------------------------------
alter table public.stock_alert_subscriptions enable row level security;
alter table public.stock_alert_jobs enable row level security;

revoke all on table public.stock_alert_subscriptions from public, anon, authenticated;
revoke all on table public.stock_alert_jobs from public, anon, authenticated;

grant select, insert, update, delete on table public.stock_alert_subscriptions to service_role;
grant select, insert, update, delete on table public.stock_alert_jobs to service_role;

notify pgrst, 'reload schema';
