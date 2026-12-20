import sharp from "sharp";

export const CATALOG_IMAGE_MAX_EDGE = 1200;
export const CATALOG_IMAGE_TARGET_MAX_BYTES = 250_000;
export const CATALOG_IMAGE_MAX_PIXELS = 40_000_000;
export const CATALOG_IMAGE_CACHE_CONTROL = "31536000";

export function versionedCatalogStoragePath(
  productId: string | null,
  extension: string,
  objectId: string
): string {
  const folder = productId ? `products/${productId}` : "tmp";
  return `${folder}/${objectId}.${extension}`;
}

export type OptimizedCatalogImage = {
  buffer: Buffer;
  contentType: "image/webp" | "image/gif" | "image/jpeg" | "image/png";
  extension: "webp" | "gif" | "jpg" | "png";
  width: number;
  height: number;
  animated: boolean;
  originalBytes: number;
  optimizedBytes: number;
  quality: number | null;
};

function originalFormat(
  format: string | undefined
): Pick<OptimizedCatalogImage, "contentType" | "extension"> {
  if (format === "gif") return { contentType: "image/gif", extension: "gif" };
  if (format === "jpeg" || format === "jpg") {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (format === "webp") return { contentType: "image/webp", extension: "webp" };
  return { contentType: "image/png", extension: "png" };
}

/**
 * Optimize a catalog image for storefront delivery.
 * Static images become WebP, keep alpha, and are never upscaled.
 * Animated GIF/WebP files are preserved instead of being flattened.
 */
export async function optimizeCatalogImage(
  input: Buffer
): Promise<OptimizedCatalogImage> {
  const probe = sharp(input, { animated: true, failOn: "none" });
  const meta = await probe.metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) {
    throw new Error("Slike ni bilo mogoče prebrati.");
  }
  if (width * height > CATALOG_IMAGE_MAX_PIXELS) {
    throw new Error("Slika je prevelika za obdelavo.");
  }

  const animated = (meta.pages ?? 1) > 1;
  if (animated) {
    const kept = originalFormat(meta.format);
    return {
      buffer: input,
      ...kept,
      width,
      height,
      animated: true,
      originalBytes: input.length,
      optimizedBytes: input.length,
      quality: null,
    };
  }

  let quality = 82;
  let output = await sharp(input, { failOn: "none" })
    .rotate()
    .resize({
      width: CATALOG_IMAGE_MAX_EDGE,
      height: CATALOG_IMAGE_MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality, alphaQuality: 90, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  while (
    output.data.length > CATALOG_IMAGE_TARGET_MAX_BYTES &&
    quality > 60
  ) {
    quality -= 6;
    output = await sharp(input, { failOn: "none" })
      .rotate()
      .resize({
        width: CATALOG_IMAGE_MAX_EDGE,
        height: CATALOG_IMAGE_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality, alphaQuality: 86, effort: 4 })
      .toBuffer({ resolveWithObject: true });
  }

  return {
    buffer: output.data,
    contentType: "image/webp",
    extension: "webp",
    width: output.info.width,
    height: output.info.height,
    animated: false,
    originalBytes: input.length,
    optimizedBytes: output.data.length,
    quality,
  };
}
