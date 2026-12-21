import type { SupabaseClient } from "@supabase/supabase-js";
import { enqueueRestockJobIfNeeded } from "@/lib/commerce/stock-alerts";

export type ReserveItem = {
  variantId: string;
  quantity: number;
};

/** Stripe Checkout sessions expire after ~24h; keep reservation slightly shorter. */
export const RESERVATION_TTL_MS = 1000 * 60 * 60 * 23; // 23 hours

export function reservationExpiresAt(from = new Date()): Date {
  return new Date(from.getTime() + RESERVATION_TTL_MS);
}

export async function reserveStockForOrder(
  supabase: SupabaseClient,
  orderId: string,
  items: ReserveItem[],
  expiresAt: Date
): Promise<{ ok: true } | { ok: false; error: string; code?: string }> {
  const payload = items.map((i) => ({
    variant_id: i.variantId,
    quantity: i.quantity,
  }));

  const { error } = await supabase.rpc("reserve_stock_for_order", {
    p_order_id: orderId,
    p_items: payload,
    p_expires_at: expiresAt.toISOString(),
  });

  if (!error) return { ok: true };

  const msg = error.message ?? "";
  if (msg.includes("INSUFFICIENT_STOCK")) {
    return {
      ok: false,
      code: "INSUFFICIENT_STOCK",
      error: "Ta parfum medtem ni več na voljo. Posodobi košarico.",
    };
  }
  if (msg.includes("NO_INVENTORY")) {
    return {
      ok: false,
      code: "NO_INVENTORY",
      error: "Izdelek ni na zalogi (zaloga ni vpisana).",
    };
  }
  console.error("reserve_stock_for_order", error.message);
  return { ok: false, error: "Zaloge ni bilo mogoče rezervirati." };
}

export async function commitReservations(
  supabase: SupabaseClient,
  orderId: string
): Promise<void> {
  const { error } = await supabase.rpc("commit_reservations_for_order", {
    p_order_id: orderId,
  });
  if (error) {
    console.error("commit_reservations", error.message);
  }
}

export async function releaseReservations(
  supabase: SupabaseClient,
  orderId: string,
  reason: "release" | "expired" = "release"
): Promise<void> {
  const { data: active } = await supabase
    .from("inventory_reservations")
    .select("variant_id, quantity")
    .eq("order_id", orderId)
    .eq("status", "active");

  const releasedByVariant = new Map<string, number>();
  for (const row of active ?? []) {
    releasedByVariant.set(
      row.variant_id,
      (releasedByVariant.get(row.variant_id) ?? 0) + (row.quantity ?? 0)
    );
  }

  const { error } = await supabase.rpc("release_reservations_for_order", {
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) {
    console.error("release_reservations", error.message);
    return;
  }

  for (const [variantId, qty] of releasedByVariant) {
    const { data: inv } = await supabase
      .from("product_inventory")
      .select("stock_quantity")
      .eq("variant_id", variantId)
      .maybeSingle();
    const next = Math.max(0, inv?.stock_quantity ?? 0);
    const previous = Math.max(0, next - qty);
    await enqueueRestockJobIfNeeded(supabase, variantId, previous, next);
  }
}

export async function releaseStaleReservations(
  supabase: SupabaseClient,
  limit = 100
): Promise<{ released: number; variantIds: string[] }> {
  // Capture candidates before RPC so we can detect 0 → >0 availability.
  const { data: stale } = await supabase
    .from("inventory_reservations")
    .select("variant_id, quantity")
    .eq("status", "active")
    .lt("expires_at", new Date().toISOString())
    .limit(limit);

  const staleVariantIds = [
    ...new Set((stale ?? []).map((row) => row.variant_id).filter(Boolean)),
  ];

  if (!staleVariantIds.length) {
    return { released: 0, variantIds: [] };
  }

  const releasedByVariant = new Map<string, number>();
  for (const row of stale ?? []) {
    releasedByVariant.set(
      row.variant_id,
      (releasedByVariant.get(row.variant_id) ?? 0) + (row.quantity ?? 0)
    );
  }

  const { data, error } = await supabase.rpc("release_stale_reservations", {
    p_limit: limit,
  });
  if (error) {
    console.error("release_stale_reservations", error.message);
    return { released: 0, variantIds: [] };
  }

  for (const [variantId, qty] of releasedByVariant) {
    const { data: inv } = await supabase
      .from("product_inventory")
      .select("stock_quantity")
      .eq("variant_id", variantId)
      .maybeSingle();
    const next = Math.max(0, inv?.stock_quantity ?? 0);
    const previous = Math.max(0, next - qty);
    await enqueueRestockJobIfNeeded(supabase, variantId, previous, next);
  }

  return {
    released: typeof data === "number" ? data : 0,
    variantIds: staleVariantIds,
  };
}
