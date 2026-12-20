import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { SellableProduct } from "@/lib/commerce/catalog";
import {
  preferredPurchaseVariantId,
  purchaseSelectionKey,
  resolvePurchasePhase,
  resolvePurchaseVariantMode,
} from "@/lib/commerce/purchase-block-state";

function product(
  variants: SellableProduct["variants"],
  isSellable = true
): SellableProduct {
  return {
    slug: "fixture-scent",
    name: "Fixture",
    brand: "Fortis",
    imageSrc: "/fixture.webp",
    concentration: "Eau de Parfum",
    variants,
    isSellable,
  };
}

const single = product([
  {
    id: "fixture-scent:100ml",
    slug: "fixture-scent",
    volumeLabel: "100 ml",
    volumeKey: "100ml",
    unitCents: 12000,
    currency: "eur",
  },
]);

const multi = product([
  {
    id: "fixture-scent:50ml",
    slug: "fixture-scent",
    volumeLabel: "50 ml",
    volumeKey: "50ml",
    unitCents: 8000,
    currency: "eur",
  },
  {
    id: "fixture-scent:100ml",
    slug: "fixture-scent",
    volumeLabel: "100 ml",
    volumeKey: "100ml",
    unitCents: 12000,
    currency: "eur",
  },
]);

function testTransitions() {
  const sequence: Array<{
    catalogReady: boolean;
    initialProduct: SellableProduct | null;
    product: SellableProduct | null;
    phase: ReturnType<typeof resolvePurchasePhase>;
    mode: ReturnType<typeof resolvePurchaseVariantMode>;
  }> = [
    {
      catalogReady: false,
      initialProduct: null,
      product: null,
      phase: "loading",
      mode: "none",
    },
    {
      catalogReady: true,
      initialProduct: null,
      product: null,
      phase: "unavailable",
      mode: "none",
    },
    {
      catalogReady: true,
      initialProduct: null,
      product: product([], false),
      phase: "unavailable",
      mode: "none",
    },
    {
      catalogReady: true,
      initialProduct: single,
      product: single,
      phase: "ready",
      mode: "single",
    },
    {
      catalogReady: false,
      initialProduct: multi,
      product: multi,
      phase: "ready",
      mode: "multi",
    },
    {
      catalogReady: true,
      initialProduct: null,
      product: multi,
      phase: "ready",
      mode: "multi",
    },
    {
      catalogReady: true,
      initialProduct: null,
      product: single,
      phase: "ready",
      mode: "single",
    },
  ];

  for (const step of sequence) {
    assert.equal(
      resolvePurchasePhase(step),
      step.phase,
      `${step.phase} / ${step.mode}`
    );
    assert.equal(resolvePurchaseVariantMode(step.product), step.mode);
  }
}

function testPreferredVariantAndSelectionKey() {
  assert.equal(
    preferredPurchaseVariantId({
      preferredVariant: "fixture-scent:100ml",
      variantIds: multi.variants.map((v) => v.id),
    }),
    "fixture-scent:100ml"
  );
  assert.equal(
    preferredPurchaseVariantId({
      preferredVariant: "missing:50ml",
      variantIds: multi.variants.map((v) => v.id),
    }),
    "fixture-scent:50ml"
  );

  const loadingKey = purchaseSelectionKey({
    slug: "fixture-scent",
    preferredVariant: "",
    variantIds: [],
    hasInitialStock: false,
  });
  const singleKey = purchaseSelectionKey({
    slug: "fixture-scent",
    preferredVariant: "",
    variantIds: single.variants.map((v) => v.id),
    hasInitialStock: true,
  });
  const multiKey = purchaseSelectionKey({
    slug: "fixture-scent",
    preferredVariant: "fixture-scent:100ml",
    variantIds: multi.variants.map((v) => v.id),
    hasInitialStock: true,
  });
  assert.notEqual(loadingKey, singleKey);
  assert.notEqual(singleKey, multiKey);
}

function testHooksRunBeforeConditionalReturns() {
  const source = fs.readFileSync(
    path.join(__dirname, "../../components/commerce/PurchaseBlock.tsx"),
    "utf8"
  );
  const firstReturn = source.indexOf('if (phase === "loading")');
  assert.ok(firstReturn > 0, "PurchaseBlock still has the loading return");
  const beforeReturns = source.slice(0, firstReturn);
  const afterReturns = source.slice(firstReturn);
  assert.match(beforeReturns, /useEffect\(/);
  assert.doesNotMatch(afterReturns, /\buse(Effect|State|Memo|Ref|Id|Callback)\(/);
}

testTransitions();
testPreferredVariantAndSelectionKey();
testHooksRunBeforeConditionalReturns();
console.log("purchase-block-state.test.ts: ok");
