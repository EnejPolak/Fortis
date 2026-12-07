import {
  CHECKOUT_IDEMPOTENCY_HEADER,
  CHECKOUT_IDEMPOTENCY_STORAGE_KEY,
} from "@/lib/commerce/checkout-client-keys";

const STOCK_CHUNK = 50;

export type StockFetchResult = {
  stock: Record<string, number | null>;
  /** true when at least one chunk returned tracked numeric stock */
  tracked: boolean;
  /** true when every requested id has a known numeric value */
  complete: boolean;
};

function checkoutKeyHeaders(): HeadersInit {
  if (typeof window === "undefined") return {};
  try {
    const key =
      window.sessionStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY) ||
      window.localStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY);
    if (!key) return {};
    return { [CHECKOUT_IDEMPOTENCY_HEADER]: key };
  } catch {
    return {};
  }
}

/**
 * Storefront-safe batched stock lookup via GET /api/commerce/stock.
 * Chunks ids (API max 50) so collection grids stay one logical request batch.
 * Includes the browser's checkout idempotency key when present so an unpaid
 * own reservation is credited (temporary available stock, not a sale).
 */
export async function fetchStockByVariantIds(
  variantIds: string[],
  signal?: AbortSignal
): Promise<StockFetchResult> {
  const ids = [...new Set(variantIds.filter(Boolean))];
  const stock: Record<string, number | null> = {};
  if (!ids.length) {
    return { stock, tracked: true, complete: true };
  }

  const headers = checkoutKeyHeaders();
  let tracked = false;
  for (let i = 0; i < ids.length; i += STOCK_CHUNK) {
    const chunk = ids.slice(i, i + STOCK_CHUNK);
    const res = await fetch(
      `/api/commerce/stock?ids=${encodeURIComponent(chunk.join(","))}`,
      { signal, headers }
    );
    if (!res.ok) {
      throw new Error("Stock request failed");
    }
    const data = (await res.json()) as {
      stock?: Record<string, number | null>;
      mode?: string;
    };
    if (data.mode === "tracked") tracked = true;
    if (!data.stock) {
      throw new Error("Stock payload missing");
    }
    for (const id of chunk) {
      const value = data.stock[id];
      stock[id] = value == null ? null : Math.max(0, value);
    }
  }

  const complete = ids.every((id) => typeof stock[id] === "number");
  return { stock, tracked, complete };
}
