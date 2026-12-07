-- Product description for partial/full withdrawal notices (no order lookup).

alter table public.withdrawal_notices
  add column if not exists products text;

comment on column public.withdrawal_notices.products is
  'Customer description of goods subject to withdrawal (whole order or specified items).';
