/**
 * Deterministic related-product ranking from structured notes + scent families.
 * No AI, embeddings, or description inference.
 */

import type { ScentFamilySlug } from "@/data/scent-families";
import { SCENT_FAMILY_OPTIONS } from "@/data/scent-families";
import type { CatalogProduct } from "@/lib/catalog/types";

/** Notes so common that shared hits count less than distinctive materials. */
const UBIQUITOUS_NOTES = new Set([
  "musk",
  "amber",
  "vanilla",
  "woody notes",
  "wood",
  "sweet notes",
  "powdery notes",
  "marine notes",
  "animalic notes",
  "citrus",
  "bergamot",
  "lemon",
  "orange",
  "cedar",
  "patchouli",
]);

/**
 * Explicit alias map → canonical note token.
 * Only exact normalized keys; do not invent attributes from prose.
 */
const NOTE_ALIASES: Record<string, string> = {
  "calabrian bergamot": "bergamot",
  "italian bergamot": "bergamot",
  "brazilian orange": "orange",
  "bitter orange": "orange",
  "passion fruit from peru": "passion fruit",
  "passion fruit from perú": "passion fruit",
  "lily of the valley": "lily of the valley",
  "indian jasmine sambac": "jasmine",
  jasmine: "jasmine",
  "jasmine sambac": "jasmine",
  olibanum: "frankincense",
  frankincense: "frankincense",
  "cedar-wood": "cedar",
  "cedar wood": "cedar",
  "virginian cedar": "cedar",
  "virginia cedar": "cedar",
  "guaiac wood": "guaiac",
  "tonka bean": "tonka",
  tonka: "tonka",
  oakmoss: "oakmoss",
  "oak moss": "oakmoss",
  "pink peppercorn": "pink pepper",
  "pink pepper": "pink pepper",
  "violet leaves": "violet leaf",
  "violet leaf": "violet leaf",
  violet: "violet",
  "akigalawood dmc": "akigalawood",
  akigalawood: "akigalawood",
  "oud blend of nature trat thai & udomsai laos": "oud",
  oud: "oud",
  suede: "suede",
  leather: "leather",
  saffron: "saffron",
  cardamom: "cardamom",
  raspberry: "raspberry",
  mango: "mango",
  "passion fruit": "passion fruit",
  benzoe: "benzoin",
  benzoin: "benzoin",
  ambergris: "ambergris",
  "italian mandarin": "mandarin",
  mandarin: "mandarin",
  "incense from oman": "incense",
  incense: "incense",
  "juniper berries": "juniper",
  juniper: "juniper",
  cypriol: "cypriol",
  tobacco: "tobacco",
  "rose & mignonette": "rose",
  "musk & oakmoss": "oakmoss",
};

const DISTINCTIVE_WEIGHT = 3;
const UBIQUITOUS_WEIGHT = 1;
const FAMILY_WEIGHT = 2;
/** Small stock preference — never overrides a stronger scent match. */
const IN_STOCK_TIE = 0.01;

export type ScentProfile = {
  notes: Set<string>;
  families: Set<ScentFamilySlug>;
};

export type RelatedScentMatch =
  | { kind: "notes"; notes: string[] }
  | { kind: "family"; familyLabel: string };

export type RelatedScentCandidate = {
  product: CatalogProduct;
  score: number;
  inStock: boolean;
  match: RelatedScentMatch;
};

function stripDiacritics(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Normalize a single note fragment to a canonical token (or empty). */
export function normalizeNoteToken(raw: string): string {
  let s = stripDiacritics(raw)
    .toLowerCase()
    .replace(/[./]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  // Drop vague wrappers that appear in seed data.
  s = s.replace(/^(notes of|note of)\s+/i, "");
  if (NOTE_ALIASES[s]) return NOTE_ALIASES[s];
  return s;
}

/** Split structured note fields on commas / newlines / bullets — never prose inference. */
export function parseStructuredNotes(
  ...fields: Array<string | null | undefined>
): Set<string> {
  const out = new Set<string>();
  for (const field of fields) {
    if (!field?.trim()) continue;
    for (const part of field.split(/[,;\n•|/]+/)) {
      const token = normalizeNoteToken(part);
      if (token) out.add(token);
    }
  }
  return out;
}

export function buildScentProfile(product: {
  notesTop?: string;
  notesHeart?: string;
  notesBase?: string;
  notes?: string;
  families?: ScentFamilySlug[];
}): ScentProfile {
  // Prefer pyramid fields; fall back to legacy `notes` only when pyramid empty.
  const pyramid = parseStructuredNotes(
    product.notesTop,
    product.notesHeart,
    product.notesBase
  );
  const notes =
    pyramid.size > 0 ? pyramid : parseStructuredNotes(product.notes);
  return {
    notes,
    families: new Set(product.families ?? []),
  };
}

function familyLabel(slug: ScentFamilySlug): string {
  return (
    SCENT_FAMILY_OPTIONS.find((o) => o.slug === slug)?.label ?? slug
  );
}

function displayNote(token: string): string {
  if (!token) return token;
  return token
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function scoreScentOverlap(
  source: ScentProfile,
  candidate: ScentProfile
): {
  score: number;
  sharedNotes: string[];
  sharedFamilies: ScentFamilySlug[];
} {
  const sharedNotes: string[] = [];
  let score = 0;

  for (const note of candidate.notes) {
    if (!source.notes.has(note)) continue;
    sharedNotes.push(note);
    score += UBIQUITOUS_NOTES.has(note)
      ? UBIQUITOUS_WEIGHT
      : DISTINCTIVE_WEIGHT;
  }

  // Prefer distinctive notes first in UI (stable alpha within tier).
  sharedNotes.sort((a, b) => {
    const ua = UBIQUITOUS_NOTES.has(a) ? 1 : 0;
    const ub = UBIQUITOUS_NOTES.has(b) ? 1 : 0;
    if (ua !== ub) return ua - ub;
    return a.localeCompare(b);
  });

  const sharedFamilies: ScentFamilySlug[] = [];
  for (const fam of candidate.families) {
    if (!source.families.has(fam)) continue;
    sharedFamilies.push(fam);
  }
  sharedFamilies.sort((a, b) => a.localeCompare(b));

  // Family contributes only when there are no shared notes (explicit fallback).
  if (sharedNotes.length === 0 && sharedFamilies.length > 0) {
    score += FAMILY_WEIGHT * sharedFamilies.length;
  }

  return { score, sharedNotes, sharedFamilies };
}

export function hasPurchasableActiveVariant(product: CatalogProduct): boolean {
  return product.variants.some((v) => v.isActive && v.unitCents > 0);
}

export function isPublishedEligible(product: CatalogProduct): boolean {
  return (
    product.publicationStatus === "published" &&
    product.brandIsActive !== false &&
    hasPurchasableActiveVariant(product)
  );
}

/**
 * Rank published products by scent similarity. Returns at most `limit`
 * candidates with score > 0. Does not pad with unrelated products.
 */
export function rankRelatedByScent(
  current: CatalogProduct,
  catalog: CatalogProduct[],
  opts?: {
    limit?: number;
    /** variantId → stock qty; missing treated as 0 */
    stockByVariantId?: Record<string, number>;
  }
): RelatedScentCandidate[] {
  const limit = opts?.limit ?? 4;
  const stockMap = opts?.stockByVariantId ?? {};
  const source = buildScentProfile(current);

  if (source.notes.size === 0 && source.families.size === 0) {
    return [];
  }

  const seenSlugs = new Set<string>([current.slug]);
  const seenIds = new Set<string>([current.id]);
  const ranked: RelatedScentCandidate[] = [];

  for (const product of catalog) {
    if (seenSlugs.has(product.slug) || seenIds.has(product.id)) continue;
    if (!isPublishedEligible(product)) continue;

    const candidate = buildScentProfile(product);
    const { score, sharedNotes, sharedFamilies } = scoreScentOverlap(
      source,
      candidate
    );
    if (score <= 0) continue;

    let match: RelatedScentMatch;
    if (sharedNotes.length > 0) {
      match = {
        kind: "notes",
        notes: sharedNotes.slice(0, 2).map(displayNote),
      };
    } else if (sharedFamilies.length > 0) {
      match = {
        kind: "family",
        familyLabel: familyLabel(sharedFamilies[0]!),
      };
    } else {
      continue;
    }

    const inStock = product.variants.some(
      (v) => v.isActive && v.unitCents > 0 && (stockMap[v.id] ?? 0) > 0
    );

    ranked.push({
      product,
      score: score + (inStock ? IN_STOCK_TIE : 0),
      inStock,
      match,
    });
    seenSlugs.add(product.slug);
    seenIds.add(product.id);
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
    return a.product.slug.localeCompare(b.product.slug);
  });

  return ranked.slice(0, limit);
}
