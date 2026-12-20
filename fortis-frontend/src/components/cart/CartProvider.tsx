"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  addLine,
  cartItemCount,
  cartSubtotalCents,
  emptyCart,
  hydrateCartLines,
  mergeCartLines,
  removeLine,
  setLineQuantity,
} from "@/lib/cart/cart-logic";
import {
  linesToReconcile,
  RECONCILED_ORDERS_KEY,
  readOrderCartSnapshot,
  reconcilePaidCart,
  type PurchasedLine,
} from "@/lib/cart/purchase-reconcile";
import { usePublishedCatalog } from "@/components/catalog/CatalogProvider";
import {
  getLocalCartServerSnapshot,
  getLocalCartSnapshot,
  readLocalCartState,
  subscribeLocalCart,
  writeLocalCartState,
} from "@/lib/cart/local-cart-store";
import {
  type CartState,
  type HydratedCartLine,
} from "@/lib/cart/types";
import {
  CHECKOUT_IDEMPOTENCY_HEADER,
  CHECKOUT_IDEMPOTENCY_STORAGE_KEY,
} from "@/lib/commerce/checkout-client-keys";
import { unitCountLabel } from "@/lib/sl-plural";

type CartContextValue = {
  ready: boolean;
  lines: HydratedCartLine[];
  itemCount: number;
  subtotalCents: number;
  isOpen: boolean;
  stockByVariant: Record<string, number | null>;
  /** Increments only after a successful addItem — for bag wobble, not hydration. */
  addSuccessVersion: number;
  openCart: () => void;
  closeCart: () => void;
  /** Merge storefront-safe stock into the cart map (batch card lookups). */
  mergeStock: (stock: Record<string, number | null>) => void;
  addItem: (
    variantId: string,
    quantity?: number,
    options?: { stock?: number | null }
  ) => {
    error?: string;
    added?: number;
    lineQuantity?: number;
    /** Total units in cart after a successful add. */
    itemCount?: number;
  };
  updateQuantity: (variantId: string, quantity: number) => { error?: string };
  removeItem: (variantId: string) => void;
  clearCart: () => void;
  /**
   * After the server reports this order paid, subtract its snapshot once.
   * Pending, failed, and repeated visits do not change the cart.
   */
  reconcilePaidOrder: (orderNumber: string, serverItems: PurchasedLine[]) => void;
  getLineQuantity: (variantId: string) => number;
  mergeGuestCart: (guest: CartState) => void;
  announce: string;
};

const CartContext = createContext<CartContextValue | null>(null);

function readLocalCart(): CartState {
  return readLocalCartState();
}

function writeLocalCart(state: CartState) {
  writeLocalCartState(state);
}

export function CartProvider({ children }: { children: ReactNode }) {
  const catalog = usePublishedCatalog();
  const localCart = useSyncExternalStore(
    subscribeLocalCart,
    getLocalCartSnapshot,
    getLocalCartServerSnapshot
  );
  const state = localCart.state;
  const ready = localCart.ready;
  const setState = (
    next: CartState | ((prev: CartState) => CartState)
  ) => {
    const resolved = typeof next === "function" ? next(readLocalCartState()) : next;
    writeLocalCartState(resolved);
  };
  const [isOpen, setIsOpen] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [addSuccessVersion, setAddSuccessVersion] = useState(0);
  const [stockByVariant, setStockByVariant] = useState<Record<string, number | null>>(
    {}
  );
  const closeTriggerRef = useRef<HTMLElement | null>(null);

  // Authenticated cart: merge guest localStorage into DB cart once per session.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    async function syncAuthCart() {
      try {
        const snapshot = readLocalCart();
        const claimsBefore = window.localStorage.getItem(RECONCILED_ORDERS_KEY);
        const put = await fetch("/api/cart", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lines: snapshot.lines, merge: true }),
        });
        // 401 = guest — keep localStorage only
        if (put.status === 401 || cancelled) return;
        if (!put.ok) return;
        if (window.localStorage.getItem(RECONCILED_ORDERS_KEY) !== claimsBefore) {
          const localNow = readLocalCart();
          await fetch("/api/cart", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lines: localNow.lines, merge: false }),
          });
          return;
        }
        const merged = (await put.json()) as CartState;
        if (!cancelled && Array.isArray(merged.lines)) {
          setState({
            lines: merged.lines,
            updatedAt: merged.updatedAt ?? new Date().toISOString(),
          });
        }
      } catch {
        /* guest or unconfigured — localStorage remains source of truth */
      }
    }

    void syncAuthCart();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready || state.lines.length === 0) return;
    let cancelled = false;
    const ids = state.lines.map((l) => l.variantId).join(",");
    const headers: HeadersInit = {};
    try {
      const checkoutKey =
        window.sessionStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY) ||
        window.localStorage.getItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY);
      if (checkoutKey) {
        headers[CHECKOUT_IDEMPOTENCY_HEADER] = checkoutKey;
      }
    } catch {
      /* storage unavailable */
    }
    fetch(`/api/commerce/stock?ids=${encodeURIComponent(ids)}`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.stock) return;
        setStockByVariant((prev) => ({ ...prev, ...data.stock }));
      })
      .catch(() => {
        /* stock API optional until configured */
      });
    return () => {
      cancelled = true;
    };
  }, [ready, state.lines]);

  const catalogVersion = `${catalog.ready ? "1" : "0"}:${catalog.entries.length}`;
  const lines = useMemo(
    () => {
      void catalogVersion;
      return hydrateCartLines(state, stockByVariant);
    },
    // Catalogue data lives in a module snapshot. Recompute when it arrives,
    // otherwise lines stay as the pre-catalogue placeholders.
    [state, stockByVariant, catalogVersion]
  );
  // Count displayed units (after stock clamp), not raw persisted qty which can
  // stay higher until the next explicit update — that made the bag show "4"
  // while the stepper showed "1".
  const itemCount = useMemo(
    () => lines.reduce((sum, line) => sum + line.quantity, 0),
    [lines]
  );
  const subtotalCents = useMemo(() => cartSubtotalCents(lines), [lines]);

  // Persist stock clamps so localStorage / badge / stepper stay aligned.
  useEffect(() => {
    if (!ready || !catalog.ready) return;
    let changed = false;
    const nextLines = state.lines.map((line) => {
      const hydrated = lines.find((l) => l.variantId === line.variantId);
      if (!hydrated || !hydrated.available) return line;
      if (hydrated.quantity === line.quantity) return line;
      if (hydrated.quantity > line.quantity) return line;
      changed = true;
      return { ...line, quantity: hydrated.quantity };
    });
    if (!changed) return;
    writeLocalCartState({
      lines: nextLines,
      updatedAt: new Date().toISOString(),
    });
  }, [ready, catalog.ready, lines, state.lines]);

  const openCart = useCallback(() => {
    closeTriggerRef.current = document.activeElement as HTMLElement | null;
    setIsOpen(true);
  }, []);

  const closeCart = useCallback(() => {
    setIsOpen(false);
    queueMicrotask(() => closeTriggerRef.current?.focus?.());
  }, []);

  const mergeStock = useCallback((stock: Record<string, number | null>) => {
    setStockByVariant((prev) => ({ ...prev, ...stock }));
  }, []);

  const addItem = useCallback(
    (variantId: string, quantity = 1, options?: { stock?: number | null }) => {
      let error: string | undefined;
      let added: number | undefined;
      let lineQuantity: number | undefined;
      let nextItemCount: number | undefined;
      const stock =
        options && "stock" in options
          ? options.stock
          : stockByVariant[variantId];
      if (options && "stock" in options) {
        setStockByVariant((prev) => ({
          ...prev,
          [variantId]: options.stock ?? null,
        }));
      }
      // Synchronous functional update — sequential rapid adds see prior qty.
      setState((prev) => {
        const result = addLine(prev, variantId, quantity, stock);
        error = result.error;
        added = result.added;
        lineQuantity = result.lineQuantity;
        if (!error) {
          nextItemCount = cartItemCount(result.state);
          setAnnounce(
            `Dodano v košarico. V košarici: ${unitCountLabel(nextItemCount)}.`
          );
        }
        return result.state;
      });
      if (!error) {
        setAddSuccessVersion((version) => version + 1);
      }
      return { error, added, lineQuantity, itemCount: nextItemCount };
    },
    [stockByVariant]
  );

  const updateQuantity = useCallback(
    (variantId: string, quantity: number) => {
      let error: string | undefined;
      setState((prev) => {
        const result = setLineQuantity(
          prev,
          variantId,
          quantity,
          stockByVariant[variantId]
        );
        error = result.error;
        return result.state;
      });
      return { error };
    },
    [stockByVariant]
  );

  const removeItem = useCallback((variantId: string) => {
    setState((prev) => removeLine(prev, variantId));
    setAnnounce("Izdelek odstranjen iz košarice.");
  }, []);

  const clearCart = useCallback(() => {
    setState(emptyCart());
  }, []);

  const reconcilePaidOrder = useCallback(
    (orderNumber: string, serverItems: PurchasedLine[]) => {
      if (typeof window === "undefined" || !orderNumber) return;
      const purchased = linesToReconcile(
        readOrderCartSnapshot(window.localStorage, orderNumber),
        serverItems
      );
      const current = readLocalCart();
      const result = reconcilePaidCart(
        current,
        orderNumber,
        purchased,
        window.localStorage
      );
      if (!result.applied) return;
      writeLocalCart(result.state);
      setState(result.state);
      void fetch("/api/cart", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: result.state.lines, merge: false }),
      }).catch(() => {
        /* guests have no server cart */
      });
    },
    []
  );

  const getLineQuantity = useCallback(
    (variantId: string) =>
      state.lines.find((l) => l.variantId === variantId)?.quantity ?? 0,
    [state.lines]
  );

  const mergeGuestCart = useCallback((guest: CartState) => {
    setState((prev) => ({
      lines: mergeCartLines(prev.lines, guest.lines),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const value: CartContextValue = {
    ready,
    lines,
    itemCount,
    subtotalCents,
    isOpen,
    stockByVariant,
    addSuccessVersion,
    openCart,
    closeCart,
    mergeStock,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    reconcilePaidOrder,
    getLineQuantity,
    mergeGuestCart,
    announce,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}
