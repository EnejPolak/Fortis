-- Manual homepage bestsellers selection (independent from is_featured / Izbor Fortis).
-- Defaults keep all existing products unselected.

alter table public.products
  add column if not exists is_homepage_bestseller boolean not null default false;

alter table public.products
  add column if not exists homepage_bestseller_rank integer not null default 0;

create index if not exists products_homepage_bestseller_idx
  on public.products (is_homepage_bestseller, homepage_bestseller_rank)
  where is_homepage_bestseller = true;
