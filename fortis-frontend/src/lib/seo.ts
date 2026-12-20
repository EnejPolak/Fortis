import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site-brand";
import { getSiteUrl, toAbsoluteUrl } from "@/lib/site";

const SEO_IMAGE_WIDTH = 1200;
const SEO_IMAGE_QUALITY = 75;

function optimizerSourceParam(original: string, absolute: string): string {
  const raw = original.trim();
  if (
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !/^\/https?:\/\//i.test(raw)
  ) {
    return raw;
  }

  try {
    const parsed = new URL(absolute);
    const site = new URL(getSiteUrl());
    if (parsed.origin === site.origin && parsed.pathname !== "/_next/image") {
      return parsed.pathname;
    }
  } catch {
    /* fall through to the absolute source */
  }

  return absolute;
}

/**
 * Public absolute image URL for Product JSON-LD, Open Graph and Twitter.
 * Source URLs are normalized first, then served through the site image optimizer
 * so crawlers reuse cached derivatives instead of fetching origin catalog files.
 */
export function toSeoImageUrl(src: string): string {
  const absolute = toAbsoluteUrl(src);
  if (!absolute) return absolute;

  try {
    if (new URL(absolute).pathname === "/_next/image") return absolute;
  } catch {
    return absolute;
  }

  const optimized = new URL("/_next/image", `${getSiteUrl()}/`);
  optimized.searchParams.set("url", optimizerSourceParam(src, absolute));
  optimized.searchParams.set("w", String(SEO_IMAGE_WIDTH));
  optimized.searchParams.set("q", String(SEO_IMAGE_QUALITY));
  return optimized.href;
}

export function toMetaDescription(text: string, fallback: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return fallback;
  if (t.length <= 160) return t;
  return `${t.slice(0, 157).trimEnd()}…`;
}

/** Product page title: “{Product} – {Brand} | Fortis Niche Atelier” */
export function productDocumentTitle(name: string, brand: string): string {
  const n = name.trim();
  const b = brand.trim();
  if (!n) return SITE_NAME;
  if (!b) return `${n} | ${SITE_NAME}`;
  return `${n} – ${b} | ${SITE_NAME}`;
}

export function brandDocumentTitle(brandDisplayName: string): string {
  const b = brandDisplayName.trim() || "Znamka";
  return `${b} | ${SITE_NAME}`;
}

/** Escape JSON for safe embedding in <script type="application/ld+json">. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function noIndexMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false },
  };
}
