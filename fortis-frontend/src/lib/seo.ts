import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site-brand";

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
