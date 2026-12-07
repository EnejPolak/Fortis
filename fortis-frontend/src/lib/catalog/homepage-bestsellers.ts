import { listHomepageBestsellers } from "@/lib/catalog/db";
import type { CatalogProduct } from "@/lib/catalog/types";
import { formatEurFromCents } from "@/lib/commerce/money";
import { getServiceSupabase } from "@/lib/supabase/admin";

/** Max curated bestsellers on the homepage carousel (scrollable). */
export const HOMEPAGE_BESTSELLERS_MAX = 24;

export type HomepageBestsellerCard = {
  slug: string;
  name: string;
  brand: string;
  imageSrc: string;
  alt: string;
  volumeLabel: string | null;
  priceLabel: string | null;
  soldOut: boolean;
  variants: Array<{ id: string; volumeLabel: string; unitCents: number }>;
  /** Authoritative available units per variant id (0 when missing/inactive). */
  stock: Record<string, number>;
};

function activeVariants(product: CatalogProduct) {
  return product.variants.filter((v) => v.isActive && v.unitCents > 0);
}

/**
 * Effective unit cents: inventory.unit_cents when set, else catalogue variant price.
 */
function effectiveUnitCents(
  catalogueCents: number,
  inventoryCents: number | null | undefined
): number {
  if (inventoryCents != null && inventoryCents >= 0) return inventoryCents;
  return catalogueCents;
}

/** Storefront price label: single amount, or “Od …” for a range. */
export function formatStorefrontPriceLabel(min: number, max: number): string {
  if (min === max) return formatEurFromCents(min);
  return `Od ${formatEurFromCents(min)}`;
}

/**
 * Load manually curated homepage bestsellers with effective prices
 * and sold-out state from inventory. Returns [] when none are eligible.
 */
export async function getHomepageBestsellerCards(): Promise<
  HomepageBestsellerCard[]
> {
  let products: CatalogProduct[] = [];
  try {
    products = await listHomepageBestsellers(HOMEPAGE_BESTSELLERS_MAX);
  } catch {
    return [];
  }
  if (!products.length) return [];

  const variants = products.flatMap((p) => activeVariants(p));
  const variantIds = variants.map((v) => v.id);

  const inventory = new Map<
    string,
    { stock: number; unitCents: number | null; isActive: boolean }
  >();
  const supabase = getServiceSupabase();
  if (supabase && variantIds.length) {
    const { data } = await supabase
      .from("product_inventory")
      .select("variant_id, stock_quantity, unit_cents, is_active")
      .in("variant_id", variantIds);
    for (const row of data ?? []) {
      inventory.set(row.variant_id, {
        stock: Math.max(0, row.stock_quantity ?? 0),
        unitCents: row.unit_cents ?? null,
        isActive: row.is_active !== false,
      });
    }
  }

  return products.map((product) => {
    const active = activeVariants(product);
    const priced: number[] = [];
    let anyInStock = false;
    const stock: Record<string, number> = {};
    const variants: Array<{
      id: string;
      volumeLabel: string;
      unitCents: number;
    }> = [];

    for (const variant of active) {
      const inv = inventory.get(variant.id);
      const cents = effectiveUnitCents(variant.unitCents, inv?.unitCents);
      if (cents > 0) {
        priced.push(cents);
        variants.push({
          id: variant.id,
          volumeLabel: variant.volumeLabel,
          unitCents: cents,
        });
      }
      const qty =
        inv?.isActive === false ? 0 : Math.max(0, inv?.stock ?? 0);
      stock[variant.id] = qty;
      if (qty > 0) anyInStock = true;
    }

    // No inventory rows → treat as sold out (cannot purchase without stock).
    const hasInventoryRow = active.some((v) => inventory.has(v.id));
    const soldOut = !hasInventoryRow || !anyInStock;

    const min = priced.length ? Math.min(...priced) : null;
    const max = priced.length ? Math.max(...priced) : null;

    return {
      slug: product.slug,
      name: product.name,
      brand: product.brandName,
      imageSrc: product.imageSrc,
      alt: product.imageAlt || product.alt || product.name,
      volumeLabel: active.length === 1 ? active[0].volumeLabel : null,
      priceLabel:
        min != null && max != null
          ? formatStorefrontPriceLabel(min, max)
          : null,
      soldOut,
      variants,
      stock,
    };
  });
}
