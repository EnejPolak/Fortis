import assert from "node:assert/strict";
import { classifyProductCardAvailability } from "@/lib/commerce/product-card-availability";

const aura = { id: "a:100ml", volumeLabel: "100 ml", unitCents: 12000 };
const travel = { id: "a:30ml", volumeLabel: "30 ml", unitCents: 4500 };

function testSingleInStock() {
  const result = classifyProductCardAvailability([aura], { "a:100ml": 2 }, {
    stockReady: true,
  });
  assert.equal(result.kind, "single");
  if (result.kind === "single") {
    assert.equal(result.available, 2);
    assert.equal(result.variant.id, "a:100ml");
  }
}

function testSoldOut() {
  const result = classifyProductCardAvailability([aura, travel], {
    "a:100ml": 0,
    "a:30ml": 0,
  }, { stockReady: true });
  assert.equal(result.kind, "sold_out");
}

function testMixedNotSoldOut() {
  const result = classifyProductCardAvailability([aura, travel], {
    "a:100ml": 0,
    "a:30ml": 1,
  }, { stockReady: true });
  assert.equal(result.kind, "multi");
  if (result.kind === "multi") {
    assert.equal(result.purchasable.length, 1);
    assert.equal(result.purchasable[0]?.id, "a:30ml");
    assert.equal(result.soldOut.length, 1);
  }
}

function testUnknownNotSoldOut() {
  const result = classifyProductCardAvailability([aura], { "a:100ml": null }, {
    stockReady: true,
  });
  assert.equal(result.kind, "unknown");
}

function testLoading() {
  const result = classifyProductCardAvailability([aura], {}, {
    stockReady: false,
  });
  assert.equal(result.kind, "loading");
}

function testFailed() {
  const result = classifyProductCardAvailability([aura], {}, {
    stockReady: true,
    stockFailed: true,
  });
  assert.equal(result.kind, "unknown");
}

function testInactive() {
  const result = classifyProductCardAvailability(
    [{ id: "x", volumeLabel: "50 ml", unitCents: 0 }],
    {},
    { stockReady: true }
  );
  assert.equal(result.kind, "inactive");
}

testSingleInStock();
testSoldOut();
testMixedNotSoldOut();
testUnknownNotSoldOut();
testLoading();
testFailed();
testInactive();
console.log("product-card-availability.test.ts: ok");
