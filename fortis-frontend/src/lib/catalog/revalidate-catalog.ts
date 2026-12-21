import { revalidatePath, revalidateTag } from "next/cache";
import { CATALOG_PUBLIC_TAG } from "@/lib/catalog/db";
import { getServiceSupabase } from "@/lib/supabase/admin";

function uniqueSlugs(slugs?: string | string[] | null): string[] {
  const list = Array.isArray(slugs) ? slugs : slugs ? [slugs] : [];
  return [...new Set(list.map((slug) => slug.trim()).filter(Boolean))];
}

export function storefrontStockPaths(slugs?: string | string[] | null): string[] {
  return ["/", ...uniqueSlugs(slugs).map((slug) => `/parfum/${slug}`)];
}

export function revalidatePublicCatalog(slug?: string, brandSlug?: string) {
  revalidateTag(CATALOG_PUBLIC_TAG, { expire: 0 });
  revalidatePath("/");
  revalidatePath("/kolekcija");
  revalidatePath("/sitemap.xml");
  revalidatePath("/robots.txt");
  revalidatePath("/api/catalog/published");
  revalidatePath("/znamka/[slug]", "page");
  if (slug) revalidatePath(`/parfum/${slug}`);
  else revalidatePath("/parfum/[slug]", "page");
  if (brandSlug) revalidatePath(`/znamka/${brandSlug}`);
  revalidatePath("/admin/izdelki");
  revalidatePath("/admin/znamke");
}

/**
 * Stock/JSON-LD snapshots live on homepage HTML and the affected PDP.
 * Never regenerate every product page for a single stock change.
 */
export function revalidateStorefrontStock(slugs?: string | string[] | null) {
  for (const path of storefrontStockPaths(slugs)) {
    revalidatePath(path);
  }
}

/** Never fail checkout, webhooks, or cron because cache invalidation failed. */
export function safeRevalidateStorefrontStock(slugs?: string | string[] | null) {
  try {
    revalidateStorefrontStock(slugs);
  } catch (err) {
    console.error(
      "storefront stock revalidate",
      err instanceof Error ? err.message : err
    );
  }
}

export async function productSlugsForOrder(orderId: string): Promise<string[]> {
  const supabase = getServiceSupabase();
  if (!supabase || !orderId) return [];
  const { data } = await supabase
    .from("order_items")
    .select("slug")
    .eq("order_id", orderId);
  return uniqueSlugs((data ?? []).map((row) => row.slug));
}

export async function productSlugsForVariantIds(
  variantIds: string[]
): Promise<string[]> {
  const ids = [...new Set(variantIds.filter(Boolean))];
  if (!ids.length) return [];
  const supabase = getServiceSupabase();
  if (!supabase) return [];
  const { data } = await supabase
    .from("product_inventory")
    .select("slug")
    .in("variant_id", ids);
  return uniqueSlugs((data ?? []).map((row) => row.slug));
}
