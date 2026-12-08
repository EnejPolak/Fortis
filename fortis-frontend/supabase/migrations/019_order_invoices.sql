-- Manual invoice PDF upload + send audit for paid orders.
-- Does not generate invoices or invoice numbers; stores admin-uploaded PDFs only.

-- Private bucket: service role only (no public/anon/authenticated object policies).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-invoices',
  'order-invoices',
  false,
  5242880, -- 5 MiB — fits Resend attachment limits with base64 outbox payload headroom
  array['application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Ensure no public/authenticated read/write on this bucket (catalog keeps its own policy).
drop policy if exists order_invoices_no_client_select on storage.objects;
drop policy if exists order_invoices_no_client_insert on storage.objects;
drop policy if exists order_invoices_no_client_update on storage.objects;
drop policy if exists order_invoices_no_client_delete on storage.objects;

create table if not exists public.order_invoice_versions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  version integer not null check (version > 0),
  storage_bucket text not null default 'order-invoices',
  storage_path text not null,
  original_filename text not null,
  byte_size integer not null check (byte_size > 0),
  content_sha256 text not null,
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_at timestamptz not null default now(),
  unique (order_id, version),
  unique (storage_path)
);

create index if not exists order_invoice_versions_order_idx
  on public.order_invoice_versions (order_id, version desc);

alter table public.orders
  add column if not exists current_invoice_version_id uuid
    references public.order_invoice_versions (id) on delete set null;

comment on column public.orders.current_invoice_version_id is
  'Latest uploaded invoice PDF version for admin delivery; null when none.';

create table if not exists public.order_invoice_sends (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  invoice_version_id uuid not null
    references public.order_invoice_versions (id) on delete restrict,
  -- Client/server UUID for this explicit send click; retries reuse the same id.
  send_operation_id uuid not null,
  dedupe_key text not null,
  email_outbox_id uuid references public.email_outbox (id) on delete set null,
  -- queued = accepted into outbox; provider_accepted = Resend returned an id;
  -- failed = outbox/provider failure. Never means mailbox delivery.
  status text not null default 'queued'
    check (status in ('queued', 'provider_accepted', 'failed')),
  intended_email text not null,
  triggered_by uuid references auth.users (id) on delete set null,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  provider_accepted_at timestamptz,
  unique (send_operation_id),
  unique (dedupe_key)
);

create index if not exists order_invoice_sends_order_idx
  on public.order_invoice_sends (order_id, created_at desc);

create index if not exists order_invoice_sends_version_idx
  on public.order_invoice_sends (invoice_version_id, created_at desc);

alter table public.order_invoice_versions enable row level security;
alter table public.order_invoice_sends enable row level security;

revoke all on table public.order_invoice_versions from anon, authenticated;
revoke all on table public.order_invoice_sends from anon, authenticated;

grant all on table public.order_invoice_versions to service_role;
grant all on table public.order_invoice_sends to service_role;

notify pgrst, 'reload schema';
