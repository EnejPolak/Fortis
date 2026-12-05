"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { fetchStockByVariantIds } from "@/lib/commerce/fetch-stock-client";

export type BatchStockStatus = "idle" | "loading" | "ready" | "error";

/**
 * Batched storefront stock for a set of variant ids (collection / bestsellers).
 * Merges into CartProvider so addItem respects real availability.
 */
export function useBatchVariantStock(variantIds: string[]) {
  const { mergeStock } = useCart();
  const idsKey = useMemo(
    () => [...new Set(variantIds.filter(Boolean))].sort().join(","),
    [variantIds]
  );
  const [stock, setStock] = useState<Record<string, number | null>>({});
  const [status, setStatus] = useState<BatchStockStatus>("idle");

  const load = useCallback(async (signal?: AbortSignal) => {
    const ids = idsKey ? idsKey.split(",") : [];
    if (!ids.length) {
      setStock({});
      setStatus("ready");
      return;
    }
    setStatus("loading");
    try {
      const result = await fetchStockByVariantIds(ids, signal);
      if (signal?.aborted) return;
      setStock(result.stock);
      mergeStock(result.stock);
      setStatus(result.complete || result.tracked ? "ready" : "error");
    } catch {
      if (signal?.aborted) return;
      setStatus("error");
    }
  }, [idsKey, mergeStock]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const retry = useCallback(() => {
    void load();
  }, [load]);

  return { stock, status, retry };
}
