import { emptyCart, parseStoredCart } from "@/lib/cart/cart-logic";
import { CART_STORAGE_KEY, type CartState } from "@/lib/cart/types";

export type LocalCartSnapshot = {
  ready: boolean;
  state: CartState;
};

const SERVER_SNAPSHOT: LocalCartSnapshot = {
  ready: false,
  state: emptyCart(),
};

let hydrated = false;
let state: CartState = SERVER_SNAPSHOT.state;
let snapshot: LocalCartSnapshot = SERVER_SNAPSHOT;
let cachedRaw: string | null | undefined;
const listeners = new Set<() => void>();

function readStoredCart(): { raw: string | null; state: CartState } {
  if (typeof window === "undefined") {
    return { raw: null, state: emptyCart() };
  }
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return { raw: null, state: emptyCart() };
    return { raw, state: parseStoredCart(JSON.parse(raw)) ?? emptyCart() };
  } catch {
    return { raw: null, state: emptyCart() };
  }
}

function emit() {
  snapshot = { ready: hydrated, state };
  listeners.forEach((listener) => listener());
}

function hydrateFromStorage() {
  const stored = readStoredCart();
  if (hydrated && stored.raw === cachedRaw) return;
  cachedRaw = stored.raw;
  state = stored.state;
  hydrated = true;
  snapshot = { ready: true, state };
}

export function subscribeLocalCart(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  if (typeof window !== "undefined" && !hydrated) {
    hydrateFromStorage();
    queueMicrotask(() => emit());
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key !== CART_STORAGE_KEY) return;
    hydrateFromStorage();
    emit();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(onStoreChange);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function getLocalCartSnapshot(): LocalCartSnapshot {
  if (typeof window !== "undefined" && !hydrated) {
    hydrateFromStorage();
  }
  return snapshot;
}

export function getLocalCartServerSnapshot(): LocalCartSnapshot {
  return SERVER_SNAPSHOT;
}

export function writeLocalCartState(next: CartState) {
  state = next;
  hydrated = true;
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(CART_STORAGE_KEY, raw);
    cachedRaw = raw;
  } catch {
    /* ignore quota */
  }
  emit();
}

export function readLocalCartState(): CartState {
  if (typeof window === "undefined") return emptyCart();
  if (!hydrated) hydrateFromStorage();
  return state;
}
