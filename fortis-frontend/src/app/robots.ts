import type { MetadataRoute } from "next";
import { getSiteUrl, isSearchIndexableDeployment } from "@/lib/site";

/**
 * robots.txt aligned with indexation policy.
 * Private/auth/commerce routes are also noindex via Metadata API — robots
 * disallow alone does not remove URLs from Google’s index.
 */
export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();

  if (!isSearchIndexableDeployment()) {
    return {
      rules: { userAgent: "*", disallow: "/" },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/admin/",
        "/api/",
        "/checkout",
        "/checkout/",
        "/racun",
        "/racun/",
        "/narocilo/",
        "/prijava",
        "/ustvari-racun",
        "/pozabljeno-geslo",
        "/novo-geslo",
        "/auth/",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
    host: new URL(base).host,
  };
}
