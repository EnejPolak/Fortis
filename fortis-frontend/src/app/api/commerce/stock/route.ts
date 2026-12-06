import { NextResponse } from "next/server";
import { CHECKOUT_IDEMPOTENCY_HEADER } from "@/lib/commerce/checkout-client-keys";
import {
  getReservationCreditsForCheckoutKey,
  getReservationCreditsForUser,
  mergeReservationCredits,
} from "@/lib/commerce/reservation-credits";
import { getStockByVariantIds } from "@/lib/commerce/stock";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Returns stock for variant ids.
 * When inventory rows exist: reported quantity (capped).
 * When inventory row is missing: 0 (never unlimited).
 * When Supabase is unconfigured: null (soft UI cap only — checkout will refuse).
 *
 * product_inventory.stock_quantity is available (unreserved) stock. For the
 * authenticated owner or bearer of a checkout idempotency key, active holds for
 * that shopper are credited so their cart is not marked sold out by their own
 * unpaid reservation.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const idsParam = searchParams.get("ids") ?? "";
  const ids = idsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);

  const supabase = getServiceSupabase();
  if (!supabase) {
    const stock: Record<string, number | null> = {};
    for (const id of ids) stock[id] = null;
    return NextResponse.json({ stock, mode: "untracked" });
  }

  if (ids.length === 0) {
    return NextResponse.json({ stock: {}, mode: "tracked" });
  }

  try {
    const userClient = await createServerSupabase();
    const {
      data: { user },
    } = userClient ? await userClient.auth.getUser() : { data: { user: null } };

    const checkoutKey = request.headers.get(CHECKOUT_IDEMPOTENCY_HEADER)?.trim() || "";

    const [userCredits, keyCredits] = await Promise.all([
      user?.id
        ? getReservationCreditsForUser(supabase, user.id)
        : Promise.resolve({} as Record<string, number>),
      checkoutKey
        ? getReservationCreditsForCheckoutKey(supabase, checkoutKey, {
            userId: user?.id ?? null,
            email: null,
          })
        : Promise.resolve({} as Record<string, number>),
    ]);

    const reservationCredits = mergeReservationCredits(userCredits, keyCredits);
    const stock = await getStockByVariantIds(ids, { reservationCredits });
    return NextResponse.json({ stock, mode: "tracked" });
  } catch {
    const stock: Record<string, number | null> = {};
    for (const id of ids) stock[id] = null;
    return NextResponse.json({ stock, mode: "untracked" });
  }
}
