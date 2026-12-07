import type { ScentFamilySlug } from "@/data/scent-families";
import { isScentFamilySlug } from "@/data/scent-families";
import type {
  CatalogBrand,
  CatalogListItem,
  CatalogProduct,
  CatalogProductImage,
  CatalogVariant,
  PublicationStatus,
} from "@/lib/catalog/types";

type BrandRow = {
  id: string;
  name: string;
  slug: string;
  display_name: string;
  description: string;
  logo_path: string | null;
  sort_order: number;
  is_active: boolean;
  updated_at: string;
};

type VariantRow = {
  id: string;
  product_id: string;
  slug: string;
  volume_label: string;
  volume_key: string;
  concentration: string;
  sku: string | null;
  unit_cents: number;
  currency: string;
  is_active: boolean;
  sort_order: number;
};

type ImageRow = {
  id: string;
  product_id: string;
  storage_path: string;
  public_url: string;
  alt_text: string;
  sort_order: number;
  is_primary: boolean;
};

type ProductRow = {
  id: string;
  brand_id: string;
  slug: string;
  name: string;
  alt: string;
  short_description: string;
  description: string;
  notes: string;
  notes_top: string;
  notes_heart: string;
  notes_base: string;
  ingredients: string;
  meta_volume: string;
  meta_concentration: string;
  image_src: string;
  image_alt: string;
  image_class_name: string | null;
  publication_status: string;
  is_featured: boolean;
  featured_rank: number;
  is_homepage_bestseller?: boolean;
  homepage_bestseller_rank?: number;
  sort_order: number;
  updated_at: string;
  brands?: BrandRow | BrandRow[] | null;
  product_variants?: VariantRow[] | null;
  product_images?: ImageRow[] | null;
  product_scent_families?: Array<{ family_slug: string }> | null;
};

function asBrand(row: BrandRow | BrandRow[] | null | undefined): BrandRow | null {
  if (!row) return null;
  return Array.isArray(row) ? row[0] ?? null : row;
}

export function mapBrand(row: BrandRow): CatalogBrand {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    displayName: row.display_name,
    description: row.description ?? "",
    logoPath: row.logo_path,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

export function mapVariant(row: VariantRow): CatalogVariant {
  return {
    id: row.id,
    productId: row.product_id,
    slug: row.slug,
    volumeLabel: row.volume_label,
    volumeKey: row.volume_key,
    concentration: row.concentration ?? "",
    sku: row.sku,
    unitCents: row.unit_cents,
    currency: "eur",
    isActive: row.is_active,
    sortOrder: row.sort_order,
  };
}

export function mapImage(row: ImageRow): CatalogProductImage {
  return {
    id: row.id,
    productId: row.product_id,
    storagePath: row.storage_path,
    publicUrl: row.public_url,
    altText: row.alt_text ?? "",
    sortOrder: row.sort_order,
    isPrimary: row.is_primary,
  };
}

function mapFamilies(
  rows: Array<{ family_slug: string }> | null | undefined
): ScentFamilySlug[] {
  const out: ScentFamilySlug[] = [];
  for (const r of rows ?? []) {
    if (isScentFamilySlug(r.family_slug)) out.push(r.family_slug);
  }
  return out;
}

function publicationStatus(value: string): PublicationStatus {
  if (value === "draft" || value === "archived" || value === "published") {
    return value;
  }
  return "draft";
}

export function mapProduct(row: ProductRow): CatalogProduct {
  const brand = asBrand(row.brands);
  const variants = (row.product_variants ?? [])
    .map(mapVariant)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.volumeLabel.localeCompare(b.volumeLabel));
  const images = (row.product_images ?? [])
    .map(mapImage)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const activePriced = variants.filter((v) => v.isActive && v.unitCents > 0);
  const cents = activePriced.map((v) => v.unitCents);
  const primaryImage =
    images.find((i) => i.isPrimary)?.publicUrl ||
    images[0]?.publicUrl ||
    row.image_src;

  return {
    id: row.id,
    brandId: row.brand_id,
    brandName: brand?.name ?? "",
    brandSlug: brand?.slug ?? "",
    brandDisplayName: brand?.display_name ?? brand?.name ?? "",
    brandLogoPath: brand?.logo_path ?? null,
    slug: row.slug,
    name: row.name,
    alt: row.alt || row.name,
    shortDescription: row.short_description ?? "",
    description: row.description ?? "",
    notes: row.notes ?? "",
    notesTop: row.notes_top ?? "",
    notesHeart: row.notes_heart ?? "",
    notesBase: row.notes_base ?? "",
    ingredients: row.ingredients ?? "",
    metaVolume: row.meta_volume,
    metaConcentration: row.meta_concentration,
    imageSrc: primaryImage,
    imageAlt: row.image_alt || row.alt || row.name,
    imageClassName: row.image_class_name,
    publicationStatus: publicationStatus(row.publication_status),
    isFeatured: row.is_featured,
    featuredRank: row.featured_rank,
    isHomepageBestseller: Boolean(row.is_homepage_bestseller),
    homepageBestsellerRank: row.homepage_bestseller_rank ?? 0,
    sortOrder: row.sort_order,
    brandIsActive: brand?.is_active !== false,
    families: mapFamilies(row.product_scent_families),
    variants,
    images,
    updatedAt: row.updated_at,
    priceCentsMin: cents.length ? Math.min(...cents) : null,
    priceCentsMax: cents.length ? Math.max(...cents) : null,
  };
}

export function mapListItem(product: CatalogProduct): CatalogListItem {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brandName,
    brandSlug: product.brandSlug,
    imageSrc: product.imageSrc,
    alt: product.alt,
    imageClassName: product.imageClassName ?? undefined,
    families: product.families,
    publicationStatus: product.publicationStatus,
    variantCount: product.variants.length,
    priceCentsMin: product.priceCentsMin,
    priceCentsMax: product.priceCentsMax,
    updatedAt: product.updatedAt,
    isFeatured: product.isFeatured,
    featuredRank: product.featuredRank,
    isHomepageBestseller: product.isHomepageBestseller,
    homepageBestsellerRank: product.homepageBestsellerRank,
  };
}

export const PRODUCT_SELECT = `
  id, brand_id, slug, name, alt, short_description, description,
  notes, notes_top, notes_heart, notes_base, ingredients,
  meta_volume, meta_concentration, image_src, image_alt, image_class_name,
  publication_status, is_featured, featured_rank,
  is_homepage_bestseller, homepage_bestseller_rank, sort_order, updated_at,
  brands ( id, name, slug, display_name, description, logo_path, sort_order, is_active, updated_at ),
  product_variants ( id, product_id, slug, volume_label, volume_key, concentration, sku, unit_cents, currency, is_active, sort_order ),
  product_images ( id, product_id, storage_path, public_url, alt_text, sort_order, is_primary ),
  product_scent_families ( family_slug )
`;
