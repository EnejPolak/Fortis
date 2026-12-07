/**
 * Slovenian VAT (DDV) helpers for VAT-inclusive retail prices.
 *
 * Verified treatment (FURS / ZDDV-1, standard rate 22 % for perfume goods and
 * taxable domestic delivery charges): prices are gross; extract included VAT
 * with the statutory converted rate rate/(100+rate). Do not add VAT on top.
 *
 * Rounding policy (order-level, integer cents):
 *   vatIncluded = round(grossCents * rateBps / (10_000 + rateBps))
 *   netCents    = grossCents - vatIncluded
 * Applied once to the order gross (subtotal + shipping − discount), not as a
 * sum of per-line rounded VAT amounts.
 */

/** Standard Slovenian VAT rate in basis points (22.00 % → 2200). */
export const SI_STANDARD_VAT_RATE_BPS = 2200;

export type InclusiveVatBreakdown = {
  rateBps: number;
  /** Gross charged to the customer (subtotal + shipping − discount). */
  grossCents: number;
  /** Net of VAT (gross − included VAT). */
  netCents: number;
  /** VAT included in the gross — never added again to the Stripe total. */
  vatIncludedCents: number;
};

/**
 * Extract included VAT from a VAT-inclusive gross amount.
 * Uses half-up rounding via Math.round on the rational product.
 */
export function extractIncludedVatCents(
  grossCents: number,
  rateBps: number = SI_STANDARD_VAT_RATE_BPS
): number {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0;
  if (!Number.isFinite(rateBps) || rateBps <= 0) return 0;
  const gross = Math.trunc(grossCents);
  const rate = Math.trunc(rateBps);
  return Math.round((gross * rate) / (10_000 + rate));
}

export function breakdownInclusiveGross(input: {
  subtotalCents: number;
  shippingCents?: number;
  discountCents?: number;
  rateBps?: number;
}): InclusiveVatBreakdown {
  const rateBps = input.rateBps ?? SI_STANDARD_VAT_RATE_BPS;
  const subtotal = Math.max(0, Math.trunc(input.subtotalCents));
  const shipping = Math.max(0, Math.trunc(input.shippingCents ?? 0));
  const discount = Math.max(0, Math.trunc(input.discountCents ?? 0));
  const grossCents = Math.max(0, subtotal + shipping - discount);
  const vatIncludedCents = extractIncludedVatCents(grossCents, rateBps);
  return {
    rateBps,
    grossCents,
    vatIncludedCents,
    netCents: grossCents - vatIncludedCents,
  };
}

/** e.g. 2200 → "22", 950 → "9,5" */
export function formatVatRatePercent(rateBps: number): string {
  const whole = Math.trunc(rateBps / 100);
  const frac = Math.abs(rateBps % 100);
  if (frac === 0) return String(whole);
  const fracStr = String(frac).padStart(2, "0").replace(/0+$/, "");
  return `${whole},${fracStr}`;
}

export function vatIncludedLabel(rateBps: number): string {
  return `Od tega DDV (${formatVatRatePercent(rateBps)} %)`;
}

/** True only when a persisted VAT snapshot exists (never invent €0 for history). */
export function hasVatSnapshot(input: {
  vatRateBps?: number | null;
  vatIncludedCents?: number | null;
  vat_rate_bps?: number | null;
  vat_included_cents?: number | null;
}): boolean {
  const rate =
    input.vatRateBps ?? input.vat_rate_bps ?? null;
  const vat =
    input.vatIncludedCents ?? input.vat_included_cents ?? null;
  return rate != null && vat != null;
}
