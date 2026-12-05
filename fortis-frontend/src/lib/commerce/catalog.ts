/**
 * Commerce catalog adapter — database is authoritative.
 * Sync helpers use an optional in-memory snapshot for client cart UX;
 * checkout always reloads from DB via validateCartLines.
 */
import {
  getProductBySlug,
  getVariantByIdFromDb,
  listPublishedProducts,
  CatalogUnavailableError,
} from "@/lib/catalog/db";
import type { CatalogProduct, CatalogVariant } from "@/lib/catalog/types";

export type ProductVariant = {
  id: string;
  slug: string;
  volumeLabel: string;
  volumeKey: string;
  unitCents: number;
  currency: "eur";
};

export type SellableProduct = {
  slug: string;
  name: string;
  brand: string;
  imageSrc: string;
  concentration: string;
  variants: ProductVariant[];
  isSellable: boolean;
  publicationStatus?: string;
};

/** Client/cart snapshot entry (no privileged inventory). */
export type CartCatalogEntry = {
  variantId: string;
  slug: string;
  name: string;
  brand: string;
  imageSrc: string;
  volumeLabel: string;
  unitCents: number;
  isPurchasable: boolean;
};

let clientSnapshot: Map<string, CartCatalogEntry> | null = null;

export function setClientCatalogSnapshot(entries: CartCatalogEntry[]) {
  clientSnapshot = new Map(entries.map((e) => [e.variantId, e]));
}

export function isClientCatalogLoaded(): boolean {
  return clientSnapshot !== null;
}

export function getClientCatalogEntry(variantId: string): CartCatalogEntry | null {
  return clientSnapshot?.get(variantId) ?? null;
}

function toSellable(product: CatalogProduct): SellableProduct | null {
  if (product.publicationStatus !== "published") {
    return {
      slug: product.slug,
      name: product.name,
      brand: product.brandName,
      imageSrc: product.imageSrc,
      concentration: product.metaConcentration,
      variants: [],
      isSellable: false,
      publicationStatus: product.publicationStatus,
    };
  }

  const variants: ProductVariant[] = product.variants
    .filter((v) => v.isActive && v.unitCents > 0)
    .map((v) => ({
      id: v.id,
      slug: v.slug,
      volumeLabel: v.volumeLabel,
      volumeKey: v.volumeKey,
      unitCents: v.unitCents,
      currency: "eur" as const,
    }));

  return {
    slug: product.slug,
    name: product.name,
    brand: product.brandName,
    imageSrc: product.imageSrc,
    concentration: product.metaConcentration,
    variants,
    isSellable: variants.length > 0,
    publicationStatus: product.publicationStatus,
  };
}

export async function getSellableProductAsync(
  slug: string
): Promise<SellableProduct | null> {
  const product = await getProductBySlug(slug, { includeUnpublished: false });
  if (!product) return null;
  return toSellable(product);
}

export async function getVariantByIdAsync(
  variantId: string
): Promise<ProductVariant | null> {
  const hit = await getVariantByIdFromDb(variantId);
  if (!hit) return null;
  if (hit.product.publicationStatus !== "published") return null;
  if (!hit.variant.isActive || hit.variant.unitCents <= 0) return null;
  return {
    id: hit.variant.id,
    slug: hit.variant.slug,
    volumeLabel: hit.variant.volumeLabel,
    volumeKey: hit.variant.volumeKey,
    unitCents: hit.variant.unitCents,
    currency: "eur",
  };
}

export async function listSellableProductsAsync(): Promise<SellableProduct[]> {
  const products = await listPublishedProducts();
  return products
    .map(toSellable)
    .filter((p): p is SellableProduct => p != null && p.isSellable);
}

export async function listVariantIdsAsync(): Promise<string[]> {
  const products = await listSellableProductsAsync();
  return products.flatMap((p) => p.variants.map((v) => v.id));
}

/**
 * Sync helpers for client cart — require setClientCatalogSnapshot first.
 * Prefer async server functions for authoritative reads.
 */
export function getVariantById(variantId: string): ProductVariant | null {
  const entry = getClientCatalogEntry(variantId);
  if (!entry || !entry.isPurchasable) return null;
  return {
    id: entry.variantId,
    slug: entry.slug,
    volumeLabel: entry.volumeLabel,
    volumeKey: entry.volumeLabel.replace(/\s+/g, "").toLowerCase(),
    unitCents: entry.unitCents,
    currency: "eur",
  };
}

export function getSellableProduct(slug: string): SellableProduct | null {
  if (!clientSnapshot) return null;
  const variants: ProductVariant[] = [];
  let meta: CartCatalogEntry | null = null;
  for (const entry of clientSnapshot.values()) {
    if (entry.slug !== slug || !entry.isPurchasable) continue;
    meta = entry;
    variants.push({
      id: entry.variantId,
      slug: entry.slug,
      volumeLabel: entry.volumeLabel,
      volumeKey: entry.volumeLabel.replace(/\s+/g, "").toLowerCase(),
      unitCents: entry.unitCents,
      currency: "eur",
    });
  }
  if (!meta || !variants.length) return null;
  return {
    slug,
    name: meta.name,
    brand: meta.brand,
    imageSrc: meta.imageSrc,
    concentration: "",
    variants,
    isSellable: true,
  };
}

export function listSellableProducts(): SellableProduct[] {
  if (!clientSnapshot) return [];
  const bySlug = new Map<string, SellableProduct>();
  for (const entry of clientSnapshot.values()) {
    if (!entry.isPurchasable) continue;
    const existing = bySlug.get(entry.slug);
    const variant: ProductVariant = {
      id: entry.variantId,
      slug: entry.slug,
      volumeLabel: entry.volumeLabel,
      volumeKey: entry.volumeLabel.replace(/\s+/g, "").toLowerCase(),
      unitCents: entry.unitCents,
      currency: "eur",
    };
    if (existing) {
      existing.variants.push(variant);
    } else {
      bySlug.set(entry.slug, {
        slug: entry.slug,
        name: entry.name,
        brand: entry.brand,
        imageSrc: entry.imageSrc,
        concentration: "",
        variants: [variant],
        isSellable: true,
      });
    }
  }
  return [...bySlug.values()];
}

export function listVariantIds(): string[] {
  return listSellableProducts().flatMap((p) => p.variants.map((v) => v.id));
}

export { CatalogUnavailableError };
export type { CatalogVariant };
