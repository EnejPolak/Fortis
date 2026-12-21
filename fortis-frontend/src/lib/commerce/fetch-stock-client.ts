import {
  CHECKOUT_IDEMPOTENCY_HEADER,
  CHECKOUT_IDEMPOTENCY_STORAGE_KEY,
} from "@/lib/commerce/checkout-client-keys";

const STOCK_CHUNK = 50;
const STOCK_TTL_MS = 12_000;

export type StockFetchResult = {
  stock: Record<string, number | null>;
  /** true when at least one chunk returned tracked numeric stock */
  tracked: boolean;
  /** true when every requested id has a known numeric value */
  complete: boolean;
};

type CacheEntry = {
  at: number;
  checkoutKey: string;
  result: StockFetchResult;
};

type ChunkResult = StockFetchResult & { cacheable: boolean };

const memory = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<StockFetchResult>>();

function checkoutKeyValue(): string {
  if (typeof window === "undefined") return "";
  try {
    return (
      window.sessionStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY) ||
      window.localStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY) ||
      ""
    );
  } catch {
    return "";
  }
}

function checkoutKeyHeaders(): HeadersInit {
  const key = checkoutKeyValue();
  if (!key) return {};
  return { [CHECKOUT_IDEMPOTENCY_HEADER]: key };
}

function idsKey(ids: string[]): string {
  return [...new Set(ids.filter(Boolean))].sort().join(",");
}

function resultForIds(
  ids: string[],
  source: Record<string, number | null>,
  tracked: boolean
): StockFetchResult | null {
  const stock: Record<string, number | null> = {};
  for (const id of ids) {
    if (!(id in source) || typeof source[id] !== "number") return null;
    stock[id] = source[id];
  }
  return {
    stock,
    tracked,
    complete: ids.every((id) => typeof stock[id] === "number"),
  };
}

function readFreshCache(
  ids: string[],
  checkoutKey: string
): StockFetchResult | null {
  const now = Date.now();
  const exact = memory.get(`${checkoutKey}::${idsKey(ids)}`);
  if (exact && now - exact.at < STOCK_TTL_MS) {
    return resultForIds(ids, exact.result.stock, exact.result.tracked);
  }
  for (const entry of memory.values()) {
    if (entry.checkoutKey !== checkoutKey) continue;
    if (now - entry.at >= STOCK_TTL_MS) continue;
    const subset = resultForIds(ids, entry.result.stock, entry.result.tracked);
    if (subset) return subset;
  }
  return null;
}

async function fetchStockChunks(ids: string[]): Promise<ChunkResult> {
  const stock: Record<string, number | null> = {};
  const headers = checkoutKeyHeaders();
  let tracked = false;
  let cacheable = !checkoutKeyValue();
  for (let i = 0; i < ids.length; i += STOCK_CHUNK) {
    const chunk = ids.slice(i, i + STOCK_CHUNK);
    const res = await fetch(
      `/api/commerce/stock?ids=${encodeURIComponent(chunk.join(","))}`,
      { headers, cache: "no-store", credentials: "same-origin" }
    );
    if (!res.ok) {
      throw new Error("Stock request failed");
    }
    if (res.headers.get("X-Fortis-Stock-Scope") !== "public") {
      cacheable = false;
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
  return { stock, tracked, complete, cacheable };
}

/**
 * Storefront-safe batched stock lookup via GET /api/commerce/stock.
 * Chunks ids (API max 50) so collection grids stay one logical request batch.
 * Includes the browser's checkout idempotency key when present so an unpaid
 * own reservation is credited (temporary available stock, not a sale).
 *
 * Concurrent identical lookups share one in-flight request. A short per-tab
 * TTL reuses a complete snapshot, including subsets of a larger collection
 * fetch, without sharing customer reservation credits across browsers.
 */
export async function fetchStockByVariantIds(
  variantIds: string[],
  signal?: AbortSignal,
  options?: { bypassCache?: boolean }
): Promise<StockFetchResult> {
  const ids = [...new Set(variantIds.filter(Boolean))];
  if (!ids.length) {
    return { stock: {}, tracked: true, complete: true };
  }

  const checkoutKey = checkoutKeyValue();
  const key = `${checkoutKey}::${idsKey(ids)}`;

  if (!options?.bypassCache && !checkoutKey) {
    const cached = readFreshCache(ids, checkoutKey);
    if (cached) return cached;
    const pending = inflight.get(key);
    if (pending) return pending;
  } else if (!options?.bypassCache) {
    const pending = inflight.get(key);
    if (pending) return pending;
  }

  const request = fetchStockChunks(ids)
    .then((result) => {
      if (result.complete && result.cacheable && !checkoutKey) {
        memory.set(key, {
          at: Date.now(),
          checkoutKey,
          result: {
            stock: result.stock,
            tracked: result.tracked,
            complete: result.complete,
          },
        });
      }
      return {
        stock: result.stock,
        tracked: result.tracked,
        complete: result.complete,
      };
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, request);
  if (!signal) return request;
  return request.then((result) => {
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return result;
  });
}
