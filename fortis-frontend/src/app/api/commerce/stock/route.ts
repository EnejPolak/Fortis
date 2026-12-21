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
import { hasSupabaseAuthCookie } from "@/lib/supabase/session-cookie";
import { cookies } from "next/headers";
import { rateLimit } from "@/lib/commerce/rate-limit";

const STOCK_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

function stockHeaders(scope: "public" | "private") {
  return {
    ...STOCK_HEADERS,
    "X-Fortis-Stock-Scope": scope,
  };
}

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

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
  const limited = rateLimit(`stock:${clientIp(request)}`, {
    limit: 120,
    windowMs: 60_000,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Preveč zahtevkov." },
      {
        status: 429,
        headers: {
          ...stockHeaders("private"),
          "Retry-After": String(limited.retryAfterSec),
        },
      }
    );
  }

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
    return NextResponse.json({ stock, mode: "untracked" }, { headers: stockHeaders("private") });
  }

  if (ids.length === 0) {
    return NextResponse.json({ stock: {}, mode: "tracked" }, { headers: stockHeaders("public") });
  }

  try {
    const cookieStore = await cookies();
    const userClient = hasSupabaseAuthCookie(cookieStore.getAll())
      ? await createServerSupabase()
      : null;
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
    const scope =
      user?.id || checkoutKey || Object.keys(reservationCredits).length > 0
        ? "private"
        : "public";
    return NextResponse.json({ stock, mode: "tracked" }, { headers: stockHeaders(scope) });
  } catch {
    const stock: Record<string, number | null> = {};
    for (const id of ids) stock[id] = null;
    return NextResponse.json({ stock, mode: "untracked" }, { headers: stockHeaders("private") });
  }
}
