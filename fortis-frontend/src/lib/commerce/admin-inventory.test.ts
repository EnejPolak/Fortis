import assert from "node:assert/strict";
import { z } from "zod";

const DEFAULT_STOCK_NOTE = "Ročna sprememba zaloge";

function buildAuditNote(optionalNote: string | null | undefined): string {
  const extra = optionalNote?.trim();
  if (!extra) return DEFAULT_STOCK_NOTE;
  return `${DEFAULT_STOCK_NOTE} — ${extra}`;
}

const bodySchema = z.object({
  variantId: z.string().min(1),
  slug: z.string().min(1),
  stockQuantity: z.number().int().min(0).max(100000),
  expectedAvailable: z.number().int().min(0).max(100000),
  note: z.string().trim().max(500).optional().nullable(),
  updateAdvanced: z.boolean().optional().default(false),
  isActive: z.boolean().optional(),
  sku: z.string().trim().max(64).nullable().optional(),
  unitCents: z.number().int().min(0).nullable().optional(),
  shippingWeightGrams: z
    .number()
    .int()
    .positive()
    .max(100000)
    .nullable()
    .optional(),
});

assert.equal(buildAuditNote(null), "Ročna sprememba zaloge");
assert.equal(buildAuditNote(""), "Ročna sprememba zaloge");
assert.equal(buildAuditNote("  "), "Ročna sprememba zaloge");
assert.equal(
  buildAuditNote("inventura"),
  "Ročna sprememba zaloge — inventura"
);

const quantityOnly = bodySchema.safeParse({
  variantId: "kinetic-mosaic:100ml",
  slug: "kinetic-mosaic",
  stockQuantity: 4,
  expectedAvailable: 3,
});
assert.equal(quantityOnly.success, true);
if (quantityOnly.success) {
  assert.equal(quantityOnly.data.updateAdvanced, false);
  assert.equal(quantityOnly.data.note ?? null, null);
}

const missingReasonStillOk = bodySchema.safeParse({
  variantId: "kinetic-mosaic:100ml",
  slug: "kinetic-mosaic",
  stockQuantity: 4,
  expectedAvailable: 3,
  note: "",
});
assert.equal(missingReasonStillOk.success, true);

const negativeRejected = bodySchema.safeParse({
  variantId: "kinetic-mosaic:100ml",
  slug: "kinetic-mosaic",
  stockQuantity: -1,
  expectedAvailable: 0,
});
assert.equal(negativeRejected.success, false);

const fractionalRejected = bodySchema.safeParse({
  variantId: "kinetic-mosaic:100ml",
  slug: "kinetic-mosaic",
  stockQuantity: 1.5,
  expectedAvailable: 1,
});
assert.equal(fractionalRejected.success, false);

console.log("admin-inventory.test.ts: ok");
