-- Catalog as DB source of truth (additive). Preserves product_inventory.variant_id.
-- Content lives here; stock/reservations stay on product_inventory.

create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  display_name text not null,
  description text not null default '',
  logo_path text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- null = never admin-edited; import may refresh. set on admin save.
  admin_revised_at timestamptz
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete restrict,
  slug text not null unique,
  name text not null,
  alt text not null default '',
  short_description text not null default '',
  description text not null default '',
  notes text not null default '',
  notes_top text not null default '',
  notes_heart text not null default '',
  notes_base text not null default '',
  ingredients text not null default '',
  meta_volume text not null default '100 ml',
  meta_concentration text not null default 'Eau de Parfum',
  image_src text not null default '',
  image_alt text not null default '',
  image_class_name text,
  publication_status text not null default 'published'
    check (publication_status in ('draft', 'published', 'archived')),
  is_featured boolean not null default false,
  featured_rank integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  admin_revised_at timestamptz
);

create table if not exists public.product_scent_families (
  product_id uuid not null references public.products(id) on delete cascade,
  family_slug text not null
    check (family_slug in ('floral','aquatic','woody','fougere','chypre','amber','weird')),
  primary key (product_id, family_slug)
);

create table if not exists public.product_variants (
  -- Stable commerce key: `${slug}:${volumeKey}` — must match product_inventory.variant_id
  id text primary key,
  product_id uuid not null references public.products(id) on delete restrict,
  slug text not null,
  volume_label text not null,
  volume_key text not null,
  concentration text not null default '',
  sku text,
  unit_cents integer not null check (unit_cents > 0),
  currency text not null default 'eur',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  admin_revised_at timestamptz,
  unique (product_id, volume_key)
);

create unique index if not exists product_variants_sku_unique
  on public.product_variants (sku)
  where sku is not null and length(trim(sku)) > 0;

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_brand_id_idx on public.products (brand_id);
create index if not exists products_publication_idx on public.products (publication_status);
create index if not exists products_featured_idx on public.products (is_featured, featured_rank)
  where is_featured = true;
create index if not exists product_variants_product_id_idx on public.product_variants (product_id);
create index if not exists product_variants_slug_idx on public.product_variants (slug);
create index if not exists product_images_product_id_idx on public.product_images (product_id);

-- Soft link inventory → variants (after import backfill). Not enforced until data ready.
-- alter later if desired:
-- alter table public.product_inventory
--   add constraint product_inventory_variant_fk
--   foreign key (variant_id) references public.product_variants(id);

alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.product_scent_families enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;

-- Public read of published catalog only (no inventory quantities).
drop policy if exists brands_public_read on public.brands;
create policy brands_public_read on public.brands
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select to anon, authenticated
  using (publication_status = 'published');

drop policy if exists product_families_public_read on public.product_scent_families;
create policy product_families_public_read on public.product_scent_families
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.publication_status = 'published'
    )
  );

drop policy if exists product_variants_public_read on public.product_variants;
create policy product_variants_public_read on public.product_variants
  for select to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.publication_status = 'published'
    )
  );

drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.publication_status = 'published'
    )
  );

revoke insert, update, delete, truncate on table public.brands from anon, authenticated;
revoke insert, update, delete, truncate on table public.products from anon, authenticated;
revoke insert, update, delete, truncate on table public.product_scent_families from anon, authenticated;
revoke insert, update, delete, truncate on table public.product_variants from anon, authenticated;
revoke insert, update, delete, truncate on table public.product_images from anon, authenticated;

grant select on table public.brands to anon, authenticated;
grant select on table public.products to anon, authenticated;
grant select on table public.product_scent_families to anon, authenticated;
grant select on table public.product_variants to anon, authenticated;
grant select on table public.product_images to anon, authenticated;

-- Storage bucket for catalog uploads (service role uploads; public read).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catalog',
  'catalog',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists catalog_images_public_read on storage.objects;
create policy catalog_images_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'catalog');

notify pgrst, 'reload schema';
