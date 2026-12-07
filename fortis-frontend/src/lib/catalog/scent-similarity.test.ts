import assert from "node:assert/strict";
import type { CatalogProduct, CatalogVariant } from "@/lib/catalog/types";
import {
  buildScentProfile,
  normalizeNoteToken,
  parseStructuredNotes,
  rankRelatedByScent,
  scoreScentOverlap,
} from "@/lib/catalog/scent-similarity";

function variant(
  id: string,
  opts?: Partial<CatalogVariant>
): CatalogVariant {
  return {
    id,
    productId: "p",
    slug: id,
    volumeLabel: "100 ml",
    volumeKey: "100ml",
    concentration: "EDP",
    sku: null,
    unitCents: 18900,
    currency: "eur",
    isActive: true,
    sortOrder: 0,
    ...opts,
  };
}

function product(
  partial: Partial<CatalogProduct> & Pick<CatalogProduct, "id" | "slug" | "name">
): CatalogProduct {
  return {
    brandId: "b",
    brandName: partial.brandName ?? "Brand",
    brandSlug: partial.brandSlug ?? "brand",
    brandDisplayName: partial.brandDisplayName ?? partial.brandName ?? "Brand",
    brandLogoPath: null,
    alt: "",
    shortDescription: "",
    description: "",
    notes: "",
    notesTop: "",
    notesHeart: "",
    notesBase: "",
    ingredients: "",
    metaVolume: "100 ml",
    metaConcentration: "EDP",
    imageSrc: "/x.webp",
    imageAlt: "",
    imageClassName: null,
    publicationStatus: "published",
    isFeatured: false,
    featuredRank: 0,
    isHomepageBestseller: false,
    homepageBestsellerRank: 0,
    sortOrder: 0,
    brandIsActive: true,
    families: [],
    variants: [variant(`${partial.id}:100ml`)],
    images: [],
    updatedAt: "2026-01-01T00:00:00Z",
    priceCentsMin: 18900,
    priceCentsMax: 18900,
    ...partial,
  };
}

assert.equal(normalizeNoteToken("Calabrian bergamot"), "bergamot");
assert.equal(normalizeNoteToken("olibanum"), "frankincense");
assert.equal(normalizeNoteToken("Cedar-wood"), "cedar");

const notes = parseStructuredNotes(
  "Passion Fruit, Mango, Violet",
  "Cardamom, Suede",
  "Leather, Tonka Bean, Musk"
);
assert.ok(notes.has("passion fruit"));
assert.ok(notes.has("tonka"));
assert.ok(notes.has("musk"));

const source = buildScentProfile({
  notesTop: "saffron, raspberry",
  notesHeart: "olibanum, jasmine",
  notesBase: "suede, musk",
  families: ["amber"],
});

const acrossBrand = buildScentProfile({
  notesTop: "raspberry, pink pepper",
  notesHeart: "rose, iris",
  notesBase: "leather, amber, musk",
  families: ["amber"],
});

const scored = scoreScentOverlap(source, acrossBrand);
assert.ok(scored.sharedNotes.includes("raspberry"));
assert.ok(scored.score > 0);
// Distinctive raspberry should outweigh ubiquitous musk alone
const muskOnly = scoreScentOverlap(source, buildScentProfile({
  notesTop: "",
  notesHeart: "",
  notesBase: "musk",
  families: [],
}));
assert.ok(scored.score > muskOnly.score);

const current = product({
  id: "1",
  slug: "kinetic-sillage",
  name: "Sillage",
  brandName: "Kinetic",
  brandSlug: "kinetic",
  notesTop: "oud, violet, saffron",
  notesHeart: "olibanum, jasmine, raspberry",
  notesBase: "suede, musk, vanilla",
  families: ["amber"],
});

const sameNotesOtherBrand = product({
  id: "2",
  slug: "hedonik-divine",
  name: "Divine Perversion",
  brandName: "Hedonik",
  brandSlug: "hedonik",
  notesTop: "raspberry, pink pepper",
  notesHeart: "rose",
  notesBase: "leather, amber, musk",
  families: ["amber"],
});

const familyOnly = product({
  id: "3",
  slug: "gravel-eau",
  name: "Eau",
  brandName: "Gravel",
  brandSlug: "gravel",
  notesTop: "apple, pear",
  notesHeart: "lilac",
  notesBase: "oak",
  families: ["amber"],
});

const unrelated = product({
  id: "4",
  slug: "headspace-pine",
  name: "Pine",
  brandName: "Headspace",
  brandSlug: "headspace",
  notesTop: "pine needle",
  notesHeart: "fir balsam",
  notesBase: "soil",
  families: ["woody"],
});

const unpublished = product({
  id: "5",
  slug: "draft-x",
  name: "Draft",
  publicationStatus: "draft",
  notesTop: "saffron, raspberry",
  families: ["amber"],
});

const noVariant = product({
  id: "6",
  slug: "no-buy",
  name: "No Buy",
  notesTop: "saffron",
  families: ["amber"],
  variants: [variant("6:100ml", { isActive: false })],
});

const duplicateSlug = product({
  id: "7",
  slug: "hedonik-divine",
  name: "Dup",
  notesTop: "saffron, raspberry, oud",
  families: ["amber"],
});

const ranked = rankRelatedByScent(
  current,
  [
    current,
    sameNotesOtherBrand,
    familyOnly,
    unrelated,
    unpublished,
    noVariant,
    duplicateSlug,
  ],
  {
    limit: 4,
    stockByVariantId: {
      "2:100ml": 3,
      "3:100ml": 0,
    },
  }
);

assert.equal(ranked.some((r) => r.product.slug === current.slug), false);
assert.equal(ranked.some((r) => r.product.slug === "draft-x"), false);
assert.equal(ranked.some((r) => r.product.slug === "no-buy"), false);
assert.equal(ranked.some((r) => r.product.slug === "headspace-pine"), false);
assert.ok(ranked.some((r) => r.product.slug === "hedonik-divine"));
assert.equal(
  ranked.filter((r) => r.product.slug === "hedonik-divine").length,
  1
);

// Cross-brand note match ranks above family-only
assert.equal(ranked[0]?.product.slug, "hedonik-divine");
assert.equal(ranked[0]?.match.kind, "notes");
assert.ok(ranked.some((r) => r.product.slug === "gravel-eau"));
const familyHit = ranked.find((r) => r.product.slug === "gravel-eau");
assert.equal(familyHit?.match.kind, "family");

// Deterministic ordering
const again = rankRelatedByScent(current, [
  unrelated,
  familyOnly,
  sameNotesOtherBrand,
  unpublished,
]);
assert.deepEqual(
  again.map((r) => r.product.slug),
  ranked.map((r) => r.product.slug)
);

// Insufficient data → empty
const bare = product({
  id: "9",
  slug: "bare",
  name: "Bare",
  notesTop: "",
  notesHeart: "",
  notesBase: "",
  families: [],
});
assert.equal(rankRelatedByScent(bare, [sameNotesOtherBrand]).length, 0);

// Do not pad to 4 with unrelated
assert.ok(ranked.length <= 4);
assert.ok(ranked.length < 4 || ranked.every((r) => r.score > 0));

console.log("scent-similarity.test.ts: ok");
