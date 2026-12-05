/**
 * Seed helpers from scripts/data/catalog-seed.json (+ variant-prices.json).
 * Runtime storefront content/prices come from Supabase — not this module.
 */
import fs from "node:fs";
import path from "node:path";

export type CatalogSeedBrand = {
  id: string;
  name: string;
  slug: string;
  display_name: string;
  description: string | null;
  logo_path: string | null;
  sort_order: number;
  is_active: boolean;
};

export type CatalogSeedVariant = {
  id: string;
  slug: string;
  volume_label: string;
  volume_key: string;
  concentration: string | null;
  unit_cents: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
};

export type CatalogSeedProduct = {
  id: string;
  brand_id: string;
  slug: string;
  name: string;
  alt: string | null;
  short_description: string | null;
  description: string | null;
  notes: string | null;
  notes_top: string | null;
  notes_heart: string | null;
  notes_base: string | null;
  ingredients: string | null;
  meta_volume: string | null;
  meta_concentration: string | null;
  image_src: string | null;
  image_alt: string | null;
  image_class_name: string | null;
  publication_status: string;
  is_featured: boolean;
  featured_rank: number;
  sort_order: number;
  product_scent_families?: Array<{ family_slug: string }>;
  product_variants?: CatalogSeedVariant[];
  product_images?: Array<{
    storage_path: string;
    public_url: string | null;
    alt_text: string | null;
    sort_order: number;
    is_primary: boolean;
  }>;
};

export type CatalogSeedFile = {
  exportedAt?: string;
  brands: CatalogSeedBrand[];
  products: CatalogSeedProduct[];
};

function resolveDataFile(name: string): string {
  const candidates = [
    path.join(process.cwd(), "scripts/data", name),
    path.join(__dirname, "../../../scripts/data", name),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return file;
  }
  throw new Error(
    `Missing scripts/data/${name} — run: npx tsx scripts/export-catalog-seed-from-db.ts`
  );
}

export function loadCatalogSeed(): CatalogSeedFile {
  const file = resolveDataFile("catalog-seed.json");
  return JSON.parse(fs.readFileSync(file, "utf8")) as CatalogSeedFile;
}

function loadVariantPriceCents(): Map<string, number> {
  const file = resolveDataFile("variant-prices.json");
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, number>;
  return new Map(Object.entries(raw));
}

export function listCodeSellableVariants(): Array<{
  variantId: string;
  slug: string;
  volumeLabel: string;
  unitCents: number;
}> {
  const seed = loadCatalogSeed();
  const prices = loadVariantPriceCents();
  const out: Array<{
    variantId: string;
    slug: string;
    volumeLabel: string;
    unitCents: number;
  }> = [];

  for (const product of seed.products) {
    for (const variant of product.product_variants ?? []) {
      const unitCents =
        prices.get(variant.id) ??
        (Number.isInteger(variant.unit_cents) ? variant.unit_cents : 0);
      if (!Number.isInteger(unitCents) || unitCents <= 0) continue;
      if (variant.is_active === false) continue;
      out.push({
        variantId: variant.id,
        slug: product.slug,
        volumeLabel: variant.volume_label,
        unitCents,
      });
    }
  }
  return out;
}

export function getSeedPriceCentsForSlug(slug: string): number | null {
  const variants = listCodeSellableVariants().filter((v) => v.slug === slug);
  if (!variants.length) return null;
  return Math.min(...variants.map((v) => v.unitCents));
}
