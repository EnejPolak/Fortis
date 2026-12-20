import { loadCatalogSeed } from "@/lib/catalog/seed-from-code";
import type { CartCatalogEntry } from "@/lib/commerce/catalog";

export type PublishedCatalogProduct = {
  slug: string;
  name: string;
  brand: string;
  brandSlug: string;
  brandDisplayName: string;
  brandLogoPath: string | null;
  imageSrc: string;
  alt: string;
  imageClassName: string | null;
  families: string[];
  description: string;
  shortDescription: string;
  notes: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  ingredients: string;
  metaVolume: string;
  metaConcentration: string;
  priceCentsMin: number | null;
  priceCentsMax: number | null;
  isFeatured: boolean;
  featuredRank: number;
  variants: Array<{ id: string; volumeLabel: string; unitCents: number }>;
};

export type PublishedCatalogPayload = {
  entries: CartCatalogEntry[];
  products: PublishedCatalogProduct[];
  exportedAt: string | null;
};

/** Read-only local catalog snapshot used only when the live database is unavailable. */
export function loadPublishedCatalogPreview(): PublishedCatalogPayload | null {
  try {
    const seed = loadCatalogSeed();
    const brands = new Map(seed.brands.map((brand) => [brand.id, brand]));
    const products: PublishedCatalogProduct[] = [];
    const entries: CartCatalogEntry[] = [];

    for (const product of seed.products) {
      if (product.publication_status !== "published") continue;
      const brand = brands.get(product.brand_id);
      if (brand && brand.is_active === false) continue;

      const variants = (product.product_variants ?? [])
        .filter((variant) => variant.is_active !== false && variant.unit_cents > 0)
        .map((variant) => ({
          id: variant.id,
          volumeLabel: variant.volume_label,
          unitCents: variant.unit_cents,
        }));
      const cents = variants.map((variant) => variant.unitCents);
      const imageSrc =
        product.product_images?.find((image) => image.is_primary)?.public_url ||
        product.image_src ||
        "";

      products.push({
        slug: product.slug,
        name: product.name,
        brand: brand?.name ?? "",
        brandSlug: brand?.slug ?? "",
        brandDisplayName: brand?.display_name || brand?.name || "",
        brandLogoPath: brand?.logo_path ?? null,
        imageSrc,
        alt: product.alt || product.name,
        imageClassName: product.image_class_name,
        families: (product.product_scent_families ?? []).map(
          (family) => family.family_slug
        ),
        description: product.description ?? "",
        shortDescription: product.short_description ?? "",
        notes: product.notes ?? "",
        notesTop: product.notes_top ?? "",
        notesHeart: product.notes_heart ?? "",
        notesBase: product.notes_base ?? "",
        ingredients: product.ingredients ?? "",
        metaVolume: product.meta_volume ?? "",
        metaConcentration: product.meta_concentration ?? "",
        priceCentsMin: cents.length ? Math.min(...cents) : null,
        priceCentsMax: cents.length ? Math.max(...cents) : null,
        isFeatured: Boolean(product.is_featured),
        featuredRank: product.featured_rank ?? 0,
        variants,
      });

      for (const variant of variants) {
        entries.push({
          variantId: variant.id,
          slug: product.slug,
          name: product.name,
          brand: brand?.name ?? "",
          imageSrc,
          volumeLabel: variant.volumeLabel,
          unitCents: variant.unitCents,
          isPurchasable: false,
        });
      }
    }

    if (!products.length) return null;
    return {
      entries,
      products,
      exportedAt: seed.exportedAt ?? null,
    };
  } catch {
    return null;
  }
}
