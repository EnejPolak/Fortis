import type { MetadataRoute } from "next";
import {
  CatalogUnavailableError,
  listBrands,
  listPublishedProducts,
} from "@/lib/catalog/db";
import { getSiteUrl, isSearchIndexableDeployment } from "@/lib/site";

const STATIC_PATHS: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/kolekcija", changeFrequency: "weekly", priority: 0.9 },
  { path: "/oNas", changeFrequency: "monthly", priority: 0.6 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.6 },
  { path: "/svetovanje", changeFrequency: "monthly", priority: 0.5 },
  { path: "/delovni-cas", changeFrequency: "monthly", priority: 0.5 },
  { path: "/pogoji-poslovanja", changeFrequency: "yearly", priority: 0.35 },
  { path: "/dostava-in-placila", changeFrequency: "yearly", priority: 0.35 },
  { path: "/vracila-in-reklamacije", changeFrequency: "yearly", priority: 0.35 },
  { path: "/odstop-od-pogodbe", changeFrequency: "yearly", priority: 0.35 },
  { path: "/politika-zasebnosti", changeFrequency: "yearly", priority: 0.3 },
  { path: "/piskotki", changeFrequency: "yearly", priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Preview/dev: empty sitemap so accidental crawls get nothing useful.
  if (!isSearchIndexableDeployment()) {
    return [];
  }

  const base = getSiteUrl();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = STATIC_PATHS.map((entry) => ({
    url: entry.path === "/" ? base : `${base}${entry.path}`,
    lastModified: now,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));

  let brandEntries: MetadataRoute.Sitemap = [];
  let parfumEntries: MetadataRoute.Sitemap = [];

  try {
    const [brands, products] = await Promise.all([
      listBrands({ activeOnly: true }),
      listPublishedProducts(),
    ]);

    const publishedBrandSlugs = new Set(
      products.map((p) => p.brandSlug).filter(Boolean)
    );

    brandEntries = brands
      .filter((b) => publishedBrandSlugs.has(b.slug))
      .map((brand) => ({
        url: `${base}/znamka/${brand.slug}`,
        lastModified: new Date(brand.updatedAt || now),
        changeFrequency: "weekly" as const,
        priority: 0.75,
      }));

    parfumEntries = products.map((item) => ({
      url: `${base}/parfum/${item.slug}`,
      lastModified: new Date(item.updatedAt || now),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    if (!(err instanceof CatalogUnavailableError)) throw err;
  }

  return [...staticEntries, ...brandEntries, ...parfumEntries];
}
