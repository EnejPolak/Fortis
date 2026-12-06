import assert from "node:assert/strict";
import {
  addLine,
  cartItemCount,
  emptyCart,
  hydrateCartLines,
  mergeCartLines,
  parseStoredCart,
  setLineQuantity,
  subtractPurchasedQuantities,
} from "@/lib/cart/cart-logic";
import { setClientCatalogSnapshot } from "@/lib/commerce/catalog";
import {
  linesToReconcile,
  readOrderCartSnapshot,
  reconcilePaidCart,
  saveOrderCartSnapshot,
  type KeyValueStore,
} from "@/lib/cart/purchase-reconcile";
import type { CartState } from "@/lib/cart/types";

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function cart(lines: CartState["lines"]): CartState {
  return { lines, updatedAt: "t0" };
}

function testStoredLinesSurviveMissingCatalog() {
  const raw = {
    lines: [
      { variantId: "kinetic-aura:100ml", slug: "kinetic-aura", quantity: 2 },
      { variantId: "removed:50ml", slug: "removed", quantity: 1 },
    ],
    updatedAt: "t0",
  };
  const parsed = parseStoredCart(raw);
  assert.equal(parsed?.lines.length, 2);
  assert.equal(parsed?.lines[0]?.quantity, 2);

  const strict = parseStoredCart(raw, { requireKnownVariant: true });
  assert.equal(strict?.lines.length, 0);

  const hydrated = hydrateCartLines(parsed!);
  assert.equal(hydrated.length, 2);
  assert.equal(hydrated[0]?.quantity, 2);
  assert.equal(hydrated[1]?.available, true);
}

function testUnavailableVariantStaysInCart() {
  setClientCatalogSnapshot([
    {
      variantId: "kinetic-aura:100ml",
      slug: "kinetic-aura",
      name: "Kinetic Aura",
      brand: "FORTIS",
      imageSrc: "/aura.jpg",
      volumeLabel: "100 ml",
      unitCents: 12000,
      isPurchasable: true,
    },
  ]);

  const state = cart([
    { variantId: "kinetic-aura:100ml", slug: "kinetic-aura", quantity: 2 },
    { variantId: "removed:50ml", slug: "removed", quantity: 1 },
  ]);
  const hydrated = hydrateCartLines(state, { "kinetic-aura:100ml": 0 });
  const aura = hydrated.find((line) => line.variantId === "kinetic-aura:100ml");
  const removed = hydrated.find((line) => line.variantId === "removed:50ml");
  assert.equal(aura?.available, false);
  assert.equal(aura?.quantity, 2);
  assert.match(aura?.unavailableReason ?? "", /zalogi/);
  assert.equal(removed?.available, false);
  assert.equal(removed?.quantity, 1);
  assert.match(removed?.unavailableReason ?? "", /ni več na voljo/);

  const kept = setLineQuantity(state, "kinetic-aura:100ml", 2, 0);
  assert.equal(typeof kept.error, "string");
  assert.equal(kept.state.lines.length, 2);
}

function testSubtractPurchasedQuantitiesOnce() {
  const before = cart([
    { variantId: "a:100ml", slug: "a", quantity: 3 },
    { variantId: "b:100ml", slug: "b", quantity: 1 },
  ]);
  const purchased = [{ variantId: "a:100ml", quantity: 2 }];
  const once = subtractPurchasedQuantities(before, purchased);
  assert.equal(once.lines.find((line) => line.variantId === "a:100ml")?.quantity, 1);
  assert.equal(once.lines.find((line) => line.variantId === "b:100ml")?.quantity, 1);

  const store = memoryStore();
  saveOrderCartSnapshot(store, "F-100", purchased);
  assert.deepEqual(readOrderCartSnapshot(store, "F-100"), purchased);
  assert.deepEqual(linesToReconcile(readOrderCartSnapshot(store, "F-100"), [
    { variantId: "a:100ml", quantity: 9 },
  ]), purchased);

  const withLaterAddition = cart([
    { variantId: "a:100ml", slug: "a", quantity: 4 },
    { variantId: "b:100ml", slug: "b", quantity: 1 },
    { variantId: "c:50ml", slug: "c", quantity: 2 },
  ]);
  const applied = reconcilePaidCart(withLaterAddition, "F-100", purchased, store);
  assert.equal(applied.applied, true);
  assert.equal(applied.state.lines.find((line) => line.variantId === "a:100ml")?.quantity, 2);
  assert.equal(applied.state.lines.find((line) => line.variantId === "c:50ml")?.quantity, 2);

  const again = reconcilePaidCart(applied.state, "F-100", purchased, store);
  assert.equal(again.applied, false);
  assert.equal(again.state.lines.find((line) => line.variantId === "a:100ml")?.quantity, 2);

  const pending = reconcilePaidCart(withLaterAddition, "", purchased, store);
  assert.equal(pending.applied, false);
  assert.equal(pending.state, withLaterAddition);
}

function testAddAndMerge() {
  setClientCatalogSnapshot([
    {
      variantId: "kinetic-aura:100ml",
      slug: "kinetic-aura",
      name: "Kinetic Aura",
      brand: "FORTIS",
      imageSrc: "/aura.jpg",
      volumeLabel: "100 ml",
      unitCents: 12000,
      isPurchasable: true,
    },
    {
      variantId: "kinetic-kayu:100ml",
      slug: "kinetic-kayu",
      name: "Kinetic Kayu",
      brand: "FORTIS",
      imageSrc: "/kayu.jpg",
      volumeLabel: "100 ml",
      unitCents: 12000,
      isPurchasable: true,
    },
  ]);

  let state = emptyCart();
  const variantA = "kinetic-aura:100ml";
  const variantB = "kinetic-kayu:100ml";

  let result = addLine(state, variantA, 1);
  assert.equal(result.error, undefined);
  state = result.state;
  assert.equal(cartItemCount(state), 1);

  result = addLine(state, variantA, 2);
  assert.equal(result.error, undefined);
  state = result.state;
  assert.equal(state.lines[0]?.quantity, 3);
  assert.equal(result.added, 2);
  assert.equal(result.lineQuantity, 3);

  result = addLine(state, variantB, 1);
  state = result.state;
  assert.equal(state.lines.length, 2);

  // Stock limit: no silent clamp; reject when requested exceeds remaining.
  result = addLine(state, variantA, 1, 5);
  assert.equal(result.error, undefined);
  state = result.state;
  assert.equal(state.lines.find((l) => l.variantId === variantA)?.quantity, 4);

  result = addLine(state, variantA, 2, 5);
  assert.match(result.error ?? "", /Dodaš lahko še 1/);
  assert.equal(state.lines.find((l) => l.variantId === variantA)?.quantity, 4);

  result = addLine(emptyCart(), variantA, 1, 1);
  assert.equal(result.error, undefined);
  const oneLeft = result.state;
  result = addLine(oneLeft, variantA, 1, 1);
  assert.match(result.error ?? "", /Edini razpoložljivi kos/);
  assert.equal(result.state.lines[0]?.quantity, 1);

  result = addLine(emptyCart(), variantA, 3, 2);
  assert.match(result.error ?? "", /Na zalogi|Izberi manjšo/);
  assert.equal(result.state.lines.length, 0);

  result = setLineQuantity(state, variantA, 1);
  state = result.state;
  assert.equal(state.lines.find((line) => line.variantId === variantA)?.quantity, 1);

  const merged = mergeCartLines(state.lines, [
    { variantId: variantA, slug: "kinetic-aura", quantity: 2 },
  ]);
  assert.equal(merged.find((line) => line.variantId === variantA)?.quantity, 3);
}

function run() {
  testStoredLinesSurviveMissingCatalog();
  testUnavailableVariantStaysInCart();
  testSubtractPurchasedQuantitiesOnce();
  testAddAndMerge();
  console.log("cart-logic.test.ts: ok");
}

run();
