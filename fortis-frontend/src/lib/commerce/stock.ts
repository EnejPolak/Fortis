import { getServiceSupabase } from "@/lib/supabase/admin";
import { CART_MAX_LINE_QTY } from "@/lib/cart/types";

/**
 * Authoritative available stock for variant ids (product_inventory.stock_quantity).
 * Missing / inactive → 0. Unconfigured Supabase → empty map (caller decides).
 */
export async function getStockByVariantIds(
  variantIds: string[]
): Promise<Record<string, number>> {
  const ids = [...new Set(variantIds.filter(Boolean))].slice(0, 50);
  const stock: Record<string, number> = {};
  for (const id of ids) stock[id] = 0;

  if (!ids.length) return stock;

  const supabase = getServiceSupabase();
  if (!supabase) return stock;

  const { data, error } = await supabase
    .from("product_inventory")
    .select("variant_id, stock_quantity, is_active")
    .in("variant_id", ids);

  if (error) {
    console.error("getStockByVariantIds", error.message);
    return stock;
  }

  for (const row of data ?? []) {
    if (row.is_active === false) {
      stock[row.variant_id] = 0;
    } else {
      stock[row.variant_id] = Math.min(
        CART_MAX_LINE_QTY,
        Math.max(0, row.stock_quantity ?? 0)
      );
    }
  }

  return stock;
}
