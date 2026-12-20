import { getServiceSupabase } from "@/lib/supabase/admin";
import { mapBrand, mapListItem, mapProduct, PRODUCT_SELECT } from "@/lib/catalog/map";
import type {
  CatalogBrand,
  CatalogListItem,
  CatalogProduct,
  CatalogVariant,
  PublicationStatus,
} from "@/lib/catalog/types";

export class CatalogUnavailableError extends Error {
  constructor(message = "Katalog trenutno ni na voljo.") {
    super(message);
    this.name = "CatalogUnavailableError";
  }
}

function requireService() {
  const supabase = getServiceSupabase();
  if (!supabase) {
    throw new CatalogUnavailableError(
      "Katalog ni konfiguriran (Supabase service role)."
    );
  }
  return supabase;
}

export async function listBrands(opts?: {
  activeOnly?: boolean;
}): Promise<CatalogBrand[]> {
  const supabase = requireService();
  let q = supabase.from("brands").select("*").order("sort_order").order("name");
  if (opts?.activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw new CatalogUnavailableError(error.message);
  return (data ?? []).map(mapBrand);
}

export async function getBrandById(id: string): Promise<CatalogBrand | null> {
  const supabase = requireService();
  const { data, error } = await supabase
    .from("brands")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new CatalogUnavailableError(error.message);
  return data ? mapBrand(data) : null;
}

export async function getBrandBySlug(
  slug: string
): Promise<CatalogBrand | null> {
  const supabase = requireService();
  const { data, error } = await supabase
    .from("brands")
    .select("*")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new CatalogUnavailableError(error.message);
  return data ? mapBrand(data) : null;
}

export async function listProducts(opts?: {
  publication?: PublicationStatus | "all";
  brandSlug?: string;
  search?: string;
  featuredOnly?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ items: CatalogListItem[]; total: number }> {
  const supabase = requireService();
  const publication = opts?.publication ?? "published";
  const limit = opts?.limit ?? 100;
  const offset = opts?.offset ?? 0;

  let q = supabase
    .from("products")
    .select(PRODUCT_SELECT, { count: "exact" })
    .order("sort_order")
    .order("name")
    .range(offset, offset + limit - 1);

  if (publication !== "all") {
    q = q.eq("publication_status", publication);
  }
  if (opts?.featuredOnly) {
    q = q.eq("is_featured", true).order("featured_rank");
  }
  if (opts?.brandSlug) {
    const { data: brand } = await supabase
      .from("brands")
      .select("id")
      .eq("slug", opts.brandSlug)
      .maybeSingle();
    if (!brand) return { items: [], total: 0 };
    q = q.eq("brand_id", brand.id);
  }
  if (opts?.search?.trim()) {
    const s = opts.search.trim().replace(/[%_,]/g, " ");
    q = q.or(
      `name.ilike.%${s}%,slug.ilike.%${s}%,alt.ilike.%${s}%`
    );
  }

  const { data, error, count } = await q;
  if (error) throw new CatalogUnavailableError(error.message);

  const items = (data ?? []).map((row) => mapListItem(mapProduct(row as never)));

  // SKU search (variant join not in or-filter easily)
  if (opts?.search?.trim()) {
    const s = opts.search.trim().toLowerCase();
    const { data: skuHits } = await supabase
      .from("product_variants")
      .select("product_id")
      .ilike("sku", `%${s}%`);
    const ids = new Set((skuHits ?? []).map((r) => r.product_id));
    if (ids.size) {
      const { data: extra } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .in("id", [...ids]);
      const mapped = (extra ?? []).map((row) =>
        mapListItem(mapProduct(row as never))
      );
      const seen = new Set(items.map((i) => i.id));
      for (const m of mapped) {
        if (!seen.has(m.id)) {
          if (publication !== "all" && m.publicationStatus !== publication) continue;
          items.push(m);
        }
      }
    }
  }

  return { items, total: count ?? items.length };
}

export async function listPublishedProducts(): Promise<CatalogProduct[]> {
  const supabase = requireService();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("publication_status", "published")
    .order("sort_order")
    .order("name");
  if (error) throw new CatalogUnavailableError(error.message);
  return (data ?? []).map((row) => mapProduct(row as never));
}

export async function getProductBySlug(
  slug: string,
  opts?: { includeUnpublished?: boolean }
): Promise<CatalogProduct | null> {
  const supabase = requireService();
  let q = supabase.from("products").select(PRODUCT_SELECT).eq("slug", slug);
  if (!opts?.includeUnpublished) {
    q = q.eq("publication_status", "published");
  }
  const { data, error } = await q.maybeSingle();
  if (error) throw new CatalogUnavailableError(error.message);
  return data ? mapProduct(data as never) : null;
}

export async function getProductById(id: string): Promise<CatalogProduct | null> {
  const supabase = requireService();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new CatalogUnavailableError(error.message);
  return data ? mapProduct(data as never) : null;
}

export async function getVariantByIdFromDb(
  variantId: string
): Promise<{ product: CatalogProduct; variant: CatalogVariant } | null> {
  const supabase = requireService();
  const { data: variant, error } = await supabase
    .from("product_variants")
    .select("*")
    .eq("id", variantId)
    .maybeSingle();
  if (error) throw new CatalogUnavailableError(error.message);
  if (!variant) return null;
  const product = await getProductById(variant.product_id);
  if (!product) return null;
  const mapped = product.variants.find((v) => v.id === variantId);
  if (!mapped) return null;
  return { product, variant: mapped };
}

export async function listFeaturedProducts(): Promise<CatalogProduct[]> {
  const supabase = requireService();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("publication_status", "published")
    .eq("is_featured", true)
    .order("featured_rank")
    .order("name");
  if (error) throw new CatalogUnavailableError(error.message);
  return (data ?? []).map((row) => mapProduct(row as never));
}

/**
 * Manual homepage bestsellers — published, active brand, eligible active variants.
 * Ordered by homepage_bestseller_rank. Does not invent rankings from sales.
 */
export async function listHomepageBestsellers(
  limit = 24
): Promise<CatalogProduct[]> {
  const supabase = requireService();
  const capped = Math.max(1, Math.min(limit, 24));
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("publication_status", "published")
    .eq("is_homepage_bestseller", true)
    .order("homepage_bestseller_rank")
    .order("name")
    .limit(capped * 2);
  if (error) throw new CatalogUnavailableError(error.message);

  return (data ?? [])
    .map((row) => mapProduct(row as never))
    .filter(
      (product) =>
        product.brandIsActive &&
        product.variants.some((v) => v.isActive && v.unitCents > 0)
    )
    .slice(0, capped);
}

export async function catalogHasRows(): Promise<boolean> {
  const supabase = getServiceSupabase();
  if (!supabase) return false;
  const { count, error } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true });
  if (error) return false;
  return (count ?? 0) > 0;
}
