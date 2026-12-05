const STOCK_CHUNK = 50;

export type StockFetchResult = {
  stock: Record<string, number | null>;
  /** true when at least one chunk returned tracked numeric stock */
  tracked: boolean;
  /** true when every requested id has a known numeric value */
  complete: boolean;
};

/**
 * Storefront-safe batched stock lookup via GET /api/commerce/stock.
 * Chunks ids (API max 50) so collection grids stay one logical request batch.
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

  let tracked = false;
  for (let i = 0; i < ids.length; i += STOCK_CHUNK) {
    const chunk = ids.slice(i, i + STOCK_CHUNK);
    const res = await fetch(
      `/api/commerce/stock?ids=${encodeURIComponent(chunk.join(","))}`,
      { signal }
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
