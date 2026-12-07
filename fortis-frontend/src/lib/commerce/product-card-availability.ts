export type ProductCardVariant = {
  id: string;
  volumeLabel: string;
  unitCents: number;
};

export type ProductCardAvailability =
  | { kind: "loading" }
  | { kind: "unknown" }
  | { kind: "inactive" }
  | {
      kind: "sold_out";
      variants: ProductCardVariant[];
    }
  | {
      kind: "single";
      variant: ProductCardVariant;
      available: number;
    }
  | {
      kind: "multi";
      variants: ProductCardVariant[];
      purchasable: Array<ProductCardVariant & { available: number }>;
      soldOut: ProductCardVariant[];
    };

/**
 * Classify storefront card availability from published variants + batched stock.
 * `null` stock = unknown (never treat as sold out).
 */
export function classifyProductCardAvailability(
  variants: ProductCardVariant[],
  stockByVariant: Record<string, number | null | undefined>,
  options?: { stockReady?: boolean; stockFailed?: boolean }
): ProductCardAvailability {
  const sellable = variants.filter((v) => v.unitCents > 0);
  if (!sellable.length) return { kind: "inactive" };

  if (options?.stockFailed) return { kind: "unknown" };
  if (options?.stockReady === false) return { kind: "loading" };

  let anyUnknown = false;
  const purchasable: Array<ProductCardVariant & { available: number }> = [];
  const soldOut: ProductCardVariant[] = [];

  for (const variant of sellable) {
    const raw = stockByVariant[variant.id];
    if (raw == null) {
      anyUnknown = true;
      continue;
    }
    const available = Math.max(0, raw);
    if (available > 0) {
      purchasable.push({ ...variant, available });
    } else {
      soldOut.push(variant);
    }
  }

  if (anyUnknown && purchasable.length === 0) {
    return { kind: "unknown" };
  }

  if (purchasable.length === 0) {
    return { kind: "sold_out", variants: sellable };
  }

  if (purchasable.length === 1 && sellable.length === 1) {
    const only = purchasable[0];
    return {
      kind: "single",
      variant: only,
      available: only.available,
    };
  }

  // Multiple catalogue variants (or mixed stock) → explicit choice.
  return {
    kind: "multi",
    variants: sellable,
    purchasable,
    soldOut,
  };
}
