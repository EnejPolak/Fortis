-- Weight-based shipping foundation.
-- Delivery stays disabled until rates, weights and carrier terms are verified.

alter table public.product_inventory
  add column if not exists shipping_weight_grams integer
    check (shipping_weight_grams is null or shipping_weight_grams > 0);

comment on column public.product_inventory.shipping_weight_grams is
  'Packed retail unit weight in grams (product + retail packaging). NULL = not shippable.';

create table if not exists public.shipping_settings (
  id integer primary key default 1 check (id = 1),
  transport_packaging_grams integer
    check (transport_packaging_grams is null or transport_packaging_grams >= 0),
  updated_at timestamptz not null default now()
);

comment on column public.shipping_settings.transport_packaging_grams is
  'Extra transport packaging weight added once per parcel. NULL = shipping not configured.';

insert into public.shipping_settings (id, transport_packaging_grams)
values (1, null)
on conflict (id) do nothing;

create table if not exists public.shipping_services (
  id text primary key,
  label text not null,
  description text not null default '',
  country_code text not null default 'SI',
  -- Admin intent; live checkout also requires SHIPPING_DELIVERY_ENABLED=true.
  enabled boolean not null default false,
  enabled_in_test boolean not null default false,
  effective_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shipping_rate_brackets (
  id uuid primary key default gen_random_uuid(),
  service_id text not null references public.shipping_services (id) on delete cascade,
  -- Inclusive upper bound in grams for this bracket.
  max_weight_grams integer not null check (max_weight_grams > 0),
  price_cents integer not null check (price_cents >= 0),
  created_at timestamptz not null default now(),
  unique (service_id, max_weight_grams)
);

create index if not exists shipping_rate_brackets_service_idx
  on public.shipping_rate_brackets (service_id, max_weight_grams);

-- Seed Pošta Slovenije domestic placeholder (disabled, no rates).
insert into public.shipping_services (
  id, label, description, country_code, enabled, enabled_in_test
) values (
  'posta_si_domestic',
  'Dostava na naslov',
  'Pošta Slovenije — samo Slovenija. Cene se vnesejo po potrditvi tarife.',
  'SI',
  false,
  false
)
on conflict (id) do nothing;

-- Immutable shipping snapshot on orders (existing rows stay readable).
alter table public.orders
  add column if not exists shipping_service_id text,
  add column if not exists shipping_service_label text,
  add column if not exists shipping_weight_grams integer
    check (shipping_weight_grams is null or shipping_weight_grams >= 0),
  add column if not exists shipping_snapshot jsonb;

alter table public.shipping_settings enable row level security;
alter table public.shipping_services enable row level security;
alter table public.shipping_rate_brackets enable row level security;

revoke all on table public.shipping_settings from public, anon, authenticated;
revoke all on table public.shipping_services from public, anon, authenticated;
revoke all on table public.shipping_rate_brackets from public, anon, authenticated;

grant select, insert, update, delete on table public.shipping_settings to service_role;
grant select, insert, update, delete on table public.shipping_services to service_role;
grant select, insert, update, delete on table public.shipping_rate_brackets to service_role;
