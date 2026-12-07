import assert from "node:assert/strict";
import {
  SI_STANDARD_VAT_RATE_BPS,
  breakdownInclusiveGross,
  extractIncludedVatCents,
  formatVatRatePercent,
  hasVatSnapshot,
  vatIncludedLabel,
} from "@/lib/commerce/vat";

function testExtractRounding() {
  // 189,00 € @ 22 % → round(18900 * 2200 / 12200) = 3408
  assert.equal(extractIncludedVatCents(18900), 3408);
  assert.equal(extractIncludedVatCents(0), 0);
  assert.equal(extractIncludedVatCents(-10), 0);

  // FURS converted rate 18.0328 % ≈ 22/122
  const gross = 19390; // 189 + 4.90
  const vat = extractIncludedVatCents(gross);
  assert.equal(vat, Math.round((gross * 2200) / 12200));
  assert.equal(gross - vat + vat, gross);
}

function testOrderBreakdownDoesNotInflateTotal() {
  const b = breakdownInclusiveGross({
    subtotalCents: 18900,
    shippingCents: 490,
  });
  assert.equal(b.rateBps, SI_STANDARD_VAT_RATE_BPS);
  assert.equal(b.grossCents, 19390);
  assert.equal(b.vatIncludedCents + b.netCents, b.grossCents);
  // Stripe charge stays gross — VAT is not additive
  assert.equal(b.grossCents, 18900 + 490);
}

function testDiscountAndPickup() {
  const pickup = breakdownInclusiveGross({
    subtotalCents: 9800,
    shippingCents: 0,
  });
  assert.equal(pickup.grossCents, 9800);
  assert.equal(pickup.vatIncludedCents, extractIncludedVatCents(9800));

  const discounted = breakdownInclusiveGross({
    subtotalCents: 10000,
    shippingCents: 490,
    discountCents: 500,
  });
  assert.equal(discounted.grossCents, 9990);
  assert.equal(
    discounted.vatIncludedCents,
    extractIncludedVatCents(9990)
  );
}

function testLabelsAndSnapshotGate() {
  assert.equal(formatVatRatePercent(2200), "22");
  assert.equal(formatVatRatePercent(950), "9,5");
  assert.equal(vatIncludedLabel(2200), "Od tega DDV (22 %)");
  assert.equal(hasVatSnapshot({ vat_rate_bps: null, vat_included_cents: 0 }), false);
  assert.equal(hasVatSnapshot({ vatRateBps: 2200, vatIncludedCents: 0 }), true);
  assert.equal(hasVatSnapshot({ vat_rate_bps: 2200, vat_included_cents: 100 }), true);
}

testExtractRounding();
testOrderBreakdownDoesNotInflateTotal();
testDiscountAndPickup();
testLabelsAndSnapshotGate();
console.log("vat.test.ts: ok");
