import assert from "node:assert/strict";
import {
  brandUpsertSchema,
  productUpsertSchema,
  validatePublishRequirements,
} from "@/lib/catalog/admin-mutations";
import { versionedCatalogStoragePath } from "@/lib/catalog/image-optimize";

const brandId = "11111111-1111-4111-8111-111111111111";

function testProductUpdateSchema() {
  const parsed = productUpsertSchema.safeParse({
    id: "22222222-2222-4222-8222-222222222222",
    brandId,
    name: "Fixture Scent",
    slug: "fixture-scent",
    publicationStatus: "published",
    imageSrc: "/fixture.webp",
    variants: [
      {
        volumeLabel: "50 ml",
        unitCents: 8000,
        isActive: true,
      },
      {
        volumeLabel: "100 ml",
        unitCents: 12000,
        isActive: true,
      },
    ],
  });
  assert.equal(parsed.success, true);
  if (!parsed.success) return;
  assert.equal(parsed.data.variants.length, 2);
  assert.deepEqual(validatePublishRequirements(parsed.data), []);
}

function testBrandUpdateSchema() {
  const parsed = brandUpsertSchema.safeParse({
    id: brandId,
    name: "Fixture Brand",
    displayName: "Fixture Brand",
    slug: "fixture-brand",
    isActive: true,
  });
  assert.equal(parsed.success, true);
  const invalid = brandUpsertSchema.safeParse({
    name: "",
    displayName: "X",
  });
  assert.equal(invalid.success, false);
}

function testImageReplacementUsesNewVersionedPath() {
  const first = versionedCatalogStoragePath(
    "22222222-2222-4222-8222-222222222222",
    "webp",
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  );
  const replacement = versionedCatalogStoragePath(
    "22222222-2222-4222-8222-222222222222",
    "webp",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
  );
  assert.notEqual(first, replacement);
  assert.match(first, /^products\/22222222-2222-4222-8222-222222222222\//);
  assert.equal(
    versionedCatalogStoragePath(null, "webp", "cccccccc-cccc-4ccc-8ccc-cccccccccccc"),
    "tmp/cccccccc-cccc-4ccc-8ccc-cccccccccccc.webp"
  );
}

testProductUpdateSchema();
testBrandUpdateSchema();
testImageReplacementUsesNewVersionedPath();
console.log("admin-mutations.test.ts: ok");
