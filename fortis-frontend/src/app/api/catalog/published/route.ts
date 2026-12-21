import { NextResponse } from "next/server";
import { listPublishedProducts, CatalogUnavailableError } from "@/lib/catalog/db";
import { loadPublishedCatalogPreview } from "@/lib/catalog/preview-snapshot";
import { isSupabaseQuotaRestriction } from "@/lib/catalog/quota";
import type { CartCatalogEntry } from "@/lib/commerce/catalog";
import { rateLimit } from "@/lib/commerce/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Public catalog snapshot for cart/collection client hydration.
 * Does not expose inventory quantities or service credentials.
 */
export async function GET(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const limited = rateLimit(`catalog-published:${ip}`, {
    limit: 60,
    windowMs: 60_000,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false as const, error: "Preveč zahtevkov." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limited.retryAfterSec),
        },
      }
    );
  }

  try {
    const products = await listPublishedProducts();
    const entries: CartCatalogEntry[] = [];
    for (const product of products) {
      for (const variant of product.variants) {
        if (!variant.isActive || variant.unitCents <= 0) continue;
        entries.push({
          variantId: variant.id,
          slug: product.slug,
          name: product.name,
          brand: product.brandName,
          imageSrc: product.imageSrc,
          volumeLabel: variant.volumeLabel,
          unitCents: variant.unitCents,
          isPurchasable: true,
        });
      }
    }

    const list = products.map((p) => ({
      slug: p.slug,
      name: p.name,
      brand: p.brandName,
      brandSlug: p.brandSlug,
      brandDisplayName: p.brandDisplayName,
      brandLogoPath: p.brandLogoPath,
      imageSrc: p.imageSrc,
      alt: p.alt,
      imageClassName: p.imageClassName,
      families: p.families,
      description: p.description,
      shortDescription: p.shortDescription,
      notes: p.notes,
      notesTop: p.notesTop,
      notesHeart: p.notesHeart,
      notesBase: p.notesBase,
      ingredients: p.ingredients,
      metaVolume: p.metaVolume,
      metaConcentration: p.metaConcentration,
      priceCentsMin: p.priceCentsMin,
      priceCentsMax: p.priceCentsMax,
      isFeatured: p.isFeatured,
      featuredRank: p.featuredRank,
      variants: p.variants
        .filter((v) => v.isActive && v.unitCents > 0)
        .map((v) => ({
          id: v.id,
          volumeLabel: v.volumeLabel,
          unitCents: v.unitCents,
        })),
    }));

    return NextResponse.json(
      { ok: true as const, preview: false, authoritative: true, entries, products: list },
      {
        headers: {
          "Cache-Control":
            "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  } catch (err) {
    const message =
      err instanceof CatalogUnavailableError
        ? err.message
        : "Katalog trenutno ni na voljo.";
    const preview = loadPublishedCatalogPreview();
    if (preview) {
      return NextResponse.json(
        {
          ok: true as const,
          preview: true,
          authoritative: false,
          quotaRestricted: isSupabaseQuotaRestriction(message),
          exportedAt: preview.exportedAt,
          entries: preview.entries,
          products: preview.products,
        },
        {
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }
    return NextResponse.json({ ok: false as const, error: message }, { status: 503 });
  }
}
