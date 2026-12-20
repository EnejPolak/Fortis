import type { SellableProduct } from "@/lib/commerce/catalog";

export type PurchasePhase = "loading" | "unavailable" | "ready";

export type PurchaseVariantMode = "none" | "single" | "multi";

export function resolvePurchasePhase(input: {
  catalogReady: boolean;
  initialProduct?: SellableProduct | null;
  product: SellableProduct | null;
}): PurchasePhase {
  if (!input.catalogReady && !input.initialProduct) return "loading";
  if (!input.product || !input.product.isSellable) return "unavailable";
  return "ready";
}

export function resolvePurchaseVariantMode(
  product: SellableProduct | null
): PurchaseVariantMode {
  if (!product?.isSellable || product.variants.length === 0) return "none";
  return product.variants.length > 1 ? "multi" : "single";
}

export function purchaseSelectionKey(input: {
  slug: string;
  preferredVariant: string;
  variantIds: string[];
  hasInitialStock: boolean;
}): string {
  return [
    input.slug,
    input.preferredVariant,
    input.variantIds.join(","),
    input.hasInitialStock ? "stock" : "nostock",
  ].join("|");
}

export function preferredPurchaseVariantId(input: {
  preferredVariant: string;
  variantIds: string[];
}): string {
  if (
    input.preferredVariant &&
    input.variantIds.includes(input.preferredVariant)
  ) {
    return input.preferredVariant;
  }
  return input.variantIds[0] ?? "";
}
