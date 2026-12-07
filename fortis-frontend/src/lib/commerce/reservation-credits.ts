import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const HOLDING_PAYMENT_STATUSES = ["pending", "processing"] as const;

export function checkoutOwnerPrincipal(opts: {
  userId: string | null;
  email: string;
}): string {
  const raw = opts.userId
    ? `user:${opts.userId}`
    : `guest:${opts.email.trim().toLowerCase()}`;
  return createHash("sha256").update(raw).digest("hex");
}

function addCredits(
  into: Record<string, number>,
  variantId: string,
  quantity: number
) {
  if (!variantId || !Number.isFinite(quantity) || quantity <= 0) return;
  into[variantId] = (into[variantId] ?? 0) + Math.floor(quantity);
}

async function creditsForOrderIds(
  supabase: SupabaseClient,
  orderIds: string[]
): Promise<Record<string, number>> {
  const credits: Record<string, number> = {};
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!ids.length) return credits;

  const { data, error } = await supabase
    .from("inventory_reservations")
    .select("variant_id, quantity")
    .in("order_id", ids)
    .eq("status", "active");

  if (error) {
    console.error("reservation credits", error.message);
    return credits;
  }

  for (const row of data ?? []) {
    addCredits(credits, row.variant_id, row.quantity ?? 0);
  }
  return credits;
}

/**
 * Active reservation quantities owned by a signed-in user (pending/processing only).
 * Never returns another customer's holds.
 */
export async function getReservationCreditsForUser(
  supabase: SupabaseClient,
  userId: string
): Promise<Record<string, number>> {
  if (!userId) return {};

  const { data: orders, error } = await supabase
    .from("orders")
    .select("id")
    .eq("user_id", userId)
    .in("payment_status", [...HOLDING_PAYMENT_STATUSES]);

  if (error) {
    console.error("reservation credits user orders", error.message);
    return {};
  }

  return creditsForOrderIds(
    supabase,
    (orders ?? []).map((row) => row.id as string)
  );
}

/**
 * Credits for the order bound to a checkout idempotency key, only when the
 * caller proves ownership (auth user or matching guest email principal).
 * An unowned or foreign key yields empty credits — never another shopper's holds.
 */
export async function getReservationCreditsForCheckoutKey(
  supabase: SupabaseClient,
  idempotencyKey: string,
  owner: { userId: string | null; email?: string | null }
): Promise<Record<string, number>> {
  const key = idempotencyKey.trim();
  if (!key) return {};

  const { data: row, error } = await supabase
    .from("checkout_idempotency_keys")
    .select("order_id, owner_principal")
    .eq("key", key)
    .maybeSingle();

  if (error) {
    console.error("reservation credits key", error.message);
    return {};
  }
  if (!row?.order_id) return {};

  const { data: order } = await supabase
    .from("orders")
    .select("id, user_id, email, payment_status")
    .eq("id", row.order_id)
    .maybeSingle();

  if (!order) return {};
  if (
    !HOLDING_PAYMENT_STATUSES.includes(
      order.payment_status as (typeof HOLDING_PAYMENT_STATUSES)[number]
    )
  ) {
    return {};
  }

  const email = (owner.email ?? "").trim().toLowerCase();
  const orderEmail = String(order.email ?? "").trim().toLowerCase();
  const ownsByUser = Boolean(owner.userId && order.user_id === owner.userId);
  const ownsByEmail = Boolean(email && orderEmail && email === orderEmail);
  const principal =
    owner.userId || email
      ? checkoutOwnerPrincipal({
          userId: owner.userId,
          email: email || orderEmail || "unknown",
        })
      : null;
  const ownsByPrincipal = Boolean(
    row.owner_principal && principal && row.owner_principal === principal
  );

  // Stock hydration: high-entropy idempotency key is a bearer capability for
  // this browser's hold only. Checkout mutations still enforce ownership.
  const ownsByKeyBearer = !owner.userId && !email;

  if (!ownsByUser && !ownsByEmail && !ownsByPrincipal && !ownsByKeyBearer) {
    return {};
  }

  return creditsForOrderIds(supabase, [order.id as string]);
}

/** Merge credit maps (sum per variant). */
export function mergeReservationCredits(
  ...maps: Array<Record<string, number> | null | undefined>
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const map of maps) {
    if (!map) continue;
    for (const [variantId, qty] of Object.entries(map)) {
      addCredits(out, variantId, qty);
    }
  }
  return out;
}

export function applyReservationCredits(
  available: number,
  credit: number | undefined
): number {
  return Math.max(0, available) + Math.max(0, credit ?? 0);
}
