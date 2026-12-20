import assert from "node:assert/strict";
import sharp from "sharp";
import { optimizeCatalogImage } from "./image-optimize";
import { isSupabaseQuotaRestriction } from "./quota";

async function main() {
  const png = await sharp({
    create: {
      width: 1600,
      height: 2000,
      channels: 4,
      background: { r: 20, g: 40, b: 60, alpha: 0.4 },
    },
  })
    .png()
    .toBuffer();

  const optimized = await optimizeCatalogImage(png);
  assert.equal(optimized.contentType, "image/webp");
  assert.equal(optimized.animated, false);
  assert.ok(optimized.width <= 1200);
  assert.ok(optimized.height <= 1200);
  assert.ok(optimized.width < 1600);
  assert.equal(optimized.height / optimized.width, 2000 / 1600);

  const small = await sharp({
    create: {
      width: 320,
      height: 400,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
  const smallOut = await optimizeCatalogImage(small);
  assert.equal(smallOut.width, 320);
  assert.equal(smallOut.height, 400);

  const meta = await sharp(smallOut.buffer).metadata();
  assert.equal(meta.hasAlpha, true);

  assert.equal(
    isSupabaseQuotaRestriction(
      "Service restricted: exceed_cached_egress_quota"
    ),
    true
  );
  assert.equal(isSupabaseQuotaRestriction("network timeout"), false);

  console.log("image-optimize tests passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
