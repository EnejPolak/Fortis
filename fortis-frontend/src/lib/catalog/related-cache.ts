import { cache } from "react";
import { unstable_cache } from "next/cache";
import {
  CATALOG_PUBLIC_TAG,
  fetchPublishedProductsUncached,
} from "@/lib/catalog/db";
import {
  rankRelatedByScent,
  type RelatedScentCandidate,
} from "@/lib/catalog/scent-similarity";
import type { CatalogProduct } from "@/lib/catalog/types";

const RELATED_SHORTLIST_LIMIT = 8;

async function computeScentShortlists(): Promise<Record<string, string[]>> {
  const catalog = await fetchPublishedProductsUncached();
  const shortlists: Record<string, string[]> = {};
  for (const product of catalog) {
    shortlists[product.slug] = rankRelatedByScent(product, catalog, {
      limit: RELATED_SHORTLIST_LIMIT,
    }).map((candidate) => candidate.product.slug);
  }
  return shortlists;
}

const getScentShortlistsCached = unstable_cache(
  computeScentShortlists,
  ["catalog-related-shortlists-v1"],
  { tags: [CATALOG_PUBLIC_TAG], revalidate: 3600 }
);

export const getCachedScentShortlistSlugs = cache(async (slug: string) => {
  const shortlists = await getScentShortlistsCached();
  return shortlists[slug] ?? [];
});

export function relatedCandidatesFromCatalog(
  current: CatalogProduct,
  catalog: CatalogProduct[],
  shortlistSlugs: string[],
  stockByVariantId?: Record<string, number>
): RelatedScentCandidate[] {
  const bySlug = new Map(catalog.map((product) => [product.slug, product]));
  const shortlist = shortlistSlugs
    .map((slug) => bySlug.get(slug))
    .filter((product): product is CatalogProduct => Boolean(product));
  return rankRelatedByScent(current, shortlist, {
    limit: 4,
    stockByVariantId,
  });
}
