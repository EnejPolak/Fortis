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
  const [loadedKey, setLoadedKey] = useState(idsKey);
  const [retryTick, setRetryTick] = useState(0);
  if (loadedKey !== idsKey) {
    setLoadedKey(idsKey);
    setStatus(idsKey ? "loading" : "ready");
    if (!idsKey) setStock({});
  }

  useEffect(() => {
    if (!idsKey) return;
    const ids = idsKey.split(",");
    const controller = new AbortController();
    void fetchStockByVariantIds(ids, controller.signal, {
      bypassCache: retryTick > 0,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setStock(result.stock);
        mergeStock(result.stock);
        setStatus(result.complete || result.tracked ? "ready" : "error");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setStatus("error");
      });
    return () => controller.abort();
  }, [idsKey, mergeStock, retryTick]);

  const retry = useCallback(() => {
    setStatus(idsKey ? "loading" : "ready");
    setRetryTick((n) => n + 1);
  }, [idsKey]);

  return { stock, status, retry };
}
