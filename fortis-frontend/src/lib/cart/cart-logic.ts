import {
  getClientCatalogEntry,
  getSellableProduct,
  getVariantById,
  isClientCatalogLoaded,
} from "@/lib/commerce/catalog";
import {
  stockAlreadyInCartMessage,
  stockCannotAddRequestedMessage,
} from "@/lib/cart/stock-messages";
import { unitCountLabel } from "@/lib/sl-plural";
import {
  CART_MAX_LINE_QTY,
  type CartLine,
  type CartState,
  type HydratedCartLine,
} from "@/lib/cart/types";

export type AddLineResult = {
  state: CartState;
  error?: string;
  /** Units actually added on success. */
  added?: number;
  /** Line quantity after a successful add. */
  lineQuantity?: number;
};

export function emptyCart(): CartState {
  return { lines: [], updatedAt: new Date().toISOString() };
}

export function clampQuantity(qty: number, max: number): number {
  if (!Number.isFinite(qty)) return 1;
  return Math.max(1, Math.min(Math.floor(qty), Math.max(1, max)));
}

export function getMaxQuantityForVariant(_variantId: string, stock?: number | null): number {
  if (stock == null) return CART_MAX_LINE_QTY;
  return Math.max(0, Math.min(CART_MAX_LINE_QTY, stock));
}

export function mergeCartLines(a: CartLine[], b: CartLine[]): CartLine[] {
  const map = new Map<string, CartLine>();
  for (const line of [...a, ...b]) {
    const existing = map.get(line.variantId);
    if (existing) {
      map.set(line.variantId, {
        ...existing,
        quantity: existing.quantity + line.quantity,
      });
    } else {
      map.set(line.variantId, { ...line });
    }
  }
  return Array.from(map.values());
}

export function addLine(
  state: CartState,
  variantId: string,
  quantity: number,
  stock?: number | null
): AddLineResult {
  const variant = getVariantById(variantId);
  if (!variant) {
    return { state, error: "Izdelek ni na voljo." };
  }

  const requested = Math.floor(quantity);
  if (!Number.isFinite(requested) || requested <= 0) {
    return { state, error: "Neveljavna količina." };
  }

  const max = getMaxQuantityForVariant(variantId, stock);
  if (max <= 0) {
    return { state, error: "Izdelek trenutno ni na zalogi." };
  }

  const existing = state.lines.find((l) => l.variantId === variantId);
  const inCart = existing?.quantity ?? 0;
  const remaining = Math.max(0, max - inCart);

  if (remaining <= 0) {
    return {
      state,
      error: stockAlreadyInCartMessage(inCart, max),
    };
  }

  // Never silently clamp — reject if the requested add exceeds remaining stock.
  if (requested > remaining) {
    return {
      state,
      error: stockCannotAddRequestedMessage({
        requested,
        remaining,
        inCart,
        max,
      }),
    };
  }

  const nextQty = inCart + requested;
  const lines = existing
    ? state.lines.map((l) =>
        l.variantId === variantId ? { ...l, quantity: nextQty } : l
      )
    : [
        ...state.lines,
        { variantId, slug: variant.slug, quantity: nextQty },
      ];

  return {
    state: { lines, updatedAt: new Date().toISOString() },
    added: requested,
    lineQuantity: nextQty,
  };
}

export function setLineQuantity(
  state: CartState,
  variantId: string,
  quantity: number,
  stock?: number | null
): { state: CartState; error?: string } {
  if (quantity <= 0) {
    return {
      state: {
        lines: state.lines.filter((l) => l.variantId !== variantId),
        updatedAt: new Date().toISOString(),
      },
    };
  }

  const max = getMaxQuantityForVariant(variantId, stock);
  if (max <= 0) {
    return {
      state,
      error: "Izdelek ni več na zalogi.",
    };
  }

  const requested = Math.floor(quantity);
  if (requested > max) {
    return {
      state,
      error: `Na zalogi je največ ${unitCountLabel(max)}.`,
    };
  }

  const qty = clampQuantity(requested, max);
  const lines = state.lines.map((l) =>
    l.variantId === variantId ? { ...l, quantity: qty } : l
  );

  return {
    state: { lines, updatedAt: new Date().toISOString() },
  };
}

export function removeLine(state: CartState, variantId: string): CartState {
  return {
    lines: state.lines.filter((l) => l.variantId !== variantId),
    updatedAt: new Date().toISOString(),
  };
}

export function cartItemCount(state: CartState): number {
  return state.lines.reduce((sum, l) => sum + l.quantity, 0);
}

function unavailableLine(
  line: CartLine,
  reason: string,
  entry?: {
    name: string;
    brand: string;
    imageSrc: string;
    volumeLabel: string;
    unitCents: number;
  } | null
): HydratedCartLine {
  return {
    ...line,
    name: entry?.name || line.slug,
    brand: entry?.brand ?? "",
    imageSrc: entry?.imageSrc ?? "",
    volumeLabel: entry?.volumeLabel ?? "",
    unitCents: entry?.unitCents ?? 0,
    lineCents: 0,
    maxQuantity: 0,
    available: false,
    unavailableReason: reason,
  };
}

export function hydrateCartLines(
  state: CartState,
  stockByVariant?: Record<string, number | null>
): HydratedCartLine[] {
  const catalogLoaded = isClientCatalogLoaded();

  return state.lines.map((line) => {
    if (!catalogLoaded) {
      return {
        ...line,
        name: line.slug,
        brand: "",
        imageSrc: "",
        volumeLabel: "",
        unitCents: 0,
        lineCents: 0,
        maxQuantity: line.quantity,
        available: true,
      } satisfies HydratedCartLine;
    }

    const entry = getClientCatalogEntry(line.variantId);
    const variant = entry?.isPurchasable ? getVariantById(line.variantId) : null;
    const product = variant ? getSellableProduct(variant.slug) : null;
    if (!entry || !variant || !product) {
      return unavailableLine(line, "Izdelek ni več na voljo.", entry);
    }

    const stock = stockByVariant?.[line.variantId];
    const max = getMaxQuantityForVariant(line.variantId, stock);
    const available = max > 0;
    const quantity = available ? clampQuantity(line.quantity, max) : line.quantity;

    return {
      ...line,
      quantity,
      name: product.name,
      brand: product.brand,
      imageSrc: product.imageSrc,
      volumeLabel: variant.volumeLabel,
      unitCents: variant.unitCents,
      lineCents: variant.unitCents * quantity,
      maxQuantity: max,
      available,
      unavailableReason: available ? undefined : "Izdelek trenutno ni na zalogi.",
    } satisfies HydratedCartLine;
  });
}

/** Remove purchased quantities. Later additions and other lines stay. */
export function subtractPurchasedQuantities(
  state: CartState,
  purchased: Array<{ variantId: string; quantity: number }>
): CartState {
  const deduct = new Map<string, number>();
  for (const line of purchased) {
    if (!line?.variantId || !Number.isFinite(line.quantity) || line.quantity < 1) continue;
    deduct.set(
      line.variantId,
      (deduct.get(line.variantId) ?? 0) + Math.floor(line.quantity)
    );
  }
  if (deduct.size === 0) return state;

  const lines = state.lines.flatMap((line) => {
    const qty = deduct.get(line.variantId);
    if (!qty) return [line];
    const next = line.quantity - qty;
    if (next <= 0) return [];
    return [{ ...line, quantity: next }];
  });

  const unchanged =
    lines.length === state.lines.length &&
    lines.every((line, index) => line === state.lines[index]);
  if (unchanged) return state;
  return { lines, updatedAt: new Date().toISOString() };
}

export function cartSubtotalCents(lines: HydratedCartLine[]): number {
  return lines.reduce((sum, l) => sum + l.lineCents, 0);
}

export function parseStoredCart(
  raw: unknown,
  opts?: { requireKnownVariant?: boolean }
): CartState | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { lines?: unknown; updatedAt?: unknown };
  if (!Array.isArray(obj.lines)) return null;
  // Unknown variants stay in the cart. Dropping them before the catalogue
  // snapshot exists wiped persisted carts on every full page load.
  const requireKnown = opts?.requireKnownVariant === true;

  const lines: CartLine[] = [];
  for (const entry of obj.lines) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.variantId !== "string" || typeof e.slug !== "string") continue;
    const quantity = Number(e.quantity);
    if (!Number.isFinite(quantity) || quantity < 1) continue;
    if (requireKnown && !getVariantById(e.variantId)) continue;
    lines.push({
      variantId: e.variantId,
      slug: e.slug,
      quantity: Math.floor(quantity),
    });
  }

  return {
    // Collapse duplicate variant rows (corrupt storage / old clients).
    lines: mergeCartLines([], lines),
    updatedAt:
      typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}
