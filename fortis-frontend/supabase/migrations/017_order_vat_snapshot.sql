-- Persist VAT-inclusive breakdown for new orders.
-- tax_cents remains the additive tax field (kept at 0); do not use it for included VAT.

alter table public.orders
  add column if not exists vat_rate_bps integer,
  add column if not exists vat_included_cents integer,
  add column if not exists net_cents integer;

comment on column public.orders.tax_cents is
  'Additive tax cents added on top of subtotal+shipping. Unused while retail prices are VAT-inclusive (stays 0).';
comment on column public.orders.vat_rate_bps is
  'VAT rate in basis points at order time (e.g. 2200 = 22%). Null on historical orders without a snapshot.';
comment on column public.orders.vat_included_cents is
  'VAT amount included in total_cents (extracted, not added). Null without snapshot.';
comment on column public.orders.net_cents is
  'Net of VAT for the order gross (total_cents − vat_included_cents when snapshot present).';

alter table public.orders
  drop constraint if exists orders_vat_rate_bps_check;
alter table public.orders
  add constraint orders_vat_rate_bps_check
  check (vat_rate_bps is null or (vat_rate_bps > 0 and vat_rate_bps <= 10000));

alter table public.orders
  drop constraint if exists orders_vat_included_cents_check;
alter table public.orders
  add constraint orders_vat_included_cents_check
  check (vat_included_cents is null or vat_included_cents >= 0);

alter table public.orders
  drop constraint if exists orders_net_cents_check;
alter table public.orders
  add constraint orders_net_cents_check
  check (net_cents is null or net_cents >= 0);
