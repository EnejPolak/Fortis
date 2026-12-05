import type { MetadataRoute } from "next";
import { listPublishedProducts } from "@/lib/catalog/db";
import { getSiteUrl } from "@/lib/site";

const STATIC_PATHS = [
  "/",
  "/kolekcija",
  "/oNas",
  "/contact",
  "/svetovanje",
  "/delovni-cas",
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();

  const staticEntries: MetadataRoute.Sitemap = STATIC_PATHS.map((path) => ({
    url: path === "/" ? base : `${base}${path}`,
    lastModified: new Date(),
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.8,
  }));

  let parfumEntries: MetadataRoute.Sitemap = [];
  try {
    const products = await listPublishedProducts();
    parfumEntries = products.map((item) => ({
      url: `${base}/parfum/${item.slug}`,
      lastModified: new Date(item.updatedAt),
      changeFrequency: "monthly",
      priority: 0.6,
    }));
  } catch {
    // Catalog unavailable — static routes only
  }

  return [...staticEntries, ...parfumEntries];
}
