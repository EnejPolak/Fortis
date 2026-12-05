import { subtractPurchasedQuantities } from "@/lib/cart/cart-logic";
import type { CartState } from "@/lib/cart/types";

export const ORDER_CART_SNAPSHOT_KEY = "fortis.orderCartSnapshots.v1";
export const RECONCILED_ORDERS_KEY = "fortis.cartReconciled.v1";

const MAX_TRACKED_ORDERS = 24;

export type PurchasedLine = { variantId: string; quantity: number };

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

function readRecord(store: KeyValueStore, key: string): Record<string, unknown> {
  try {
    const raw = store.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function normalizeLines(value: unknown): PurchasedLine[] {
  if (!Array.isArray(value)) return [];
  const lines: PurchasedLine[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const line = entry as { variantId?: unknown; quantity?: unknown };
    if (typeof line.variantId !== "string" || !line.variantId) continue;
    const quantity = Number(line.quantity);
    if (!Number.isFinite(quantity) || quantity < 1) continue;
    lines.push({ variantId: line.variantId, quantity: Math.floor(quantity) });
  }
  return lines;
}

function rememberKey(keys: string[], orderNumber: string): string[] {
  const rest = keys.filter((key) => key !== orderNumber);
  return [...rest.slice(-(MAX_TRACKED_ORDERS - 1)), orderNumber];
}

/** Cart lines submitted for this order. Later cart edits are not included. */
export function saveOrderCartSnapshot(
  store: KeyValueStore,
  orderNumber: string,
  lines: PurchasedLine[]
): void {
  const normalized = normalizeLines(lines);
  if (!orderNumber || normalized.length === 0) return;
  const current = readRecord(store, ORDER_CART_SNAPSHOT_KEY);
  const next: Record<string, PurchasedLine[]> = {};
  for (const key of rememberKey(Object.keys(current), orderNumber)) {
    const value = key === orderNumber ? normalized : normalizeLines(current[key]);
    if (value.length > 0) next[key] = value;
  }
  store.setItem(ORDER_CART_SNAPSHOT_KEY, JSON.stringify(next));
}

export function readOrderCartSnapshot(
  store: KeyValueStore,
  orderNumber: string
): PurchasedLine[] | null {
  const value = normalizeLines(readRecord(store, ORDER_CART_SNAPSHOT_KEY)[orderNumber]);
  return value.length > 0 ? value : null;
}

export function linesToReconcile(
  snapshot: PurchasedLine[] | null,
  serverItems: PurchasedLine[]
): PurchasedLine[] {
  return snapshot && snapshot.length > 0 ? snapshot : normalizeLines(serverItems);
}

/** Returns false when this order was already reconciled. */
export function claimOrderReconciliation(
  store: KeyValueStore,
  orderNumber: string
): boolean {
  if (!orderNumber) return false;
  const current = readRecord(store, RECONCILED_ORDERS_KEY);
  if (current[orderNumber] === true) return false;
  const next: Record<string, true> = {};
  for (const key of rememberKey(Object.keys(current), orderNumber)) {
    if (key === orderNumber || current[key] === true) next[key] = true;
  }
  store.setItem(RECONCILED_ORDERS_KEY, JSON.stringify(next));
  return true;
}

export function reconcilePaidCart(
  state: CartState,
  orderNumber: string,
  purchased: PurchasedLine[],
  store: KeyValueStore
): { state: CartState; applied: boolean } {
  const lines = normalizeLines(purchased);
  if (!orderNumber || lines.length === 0) return { state, applied: false };
  if (!claimOrderReconciliation(store, orderNumber)) {
    return { state, applied: false };
  }
  return { state: subtractPurchasedQuantities(state, lines), applied: true };
}
