import Link from "next/link";
import { KolekcijaClient } from "@/components/kolekcija/KolekcijaClient";
import {
  CatalogUnavailableError,
  listPublishedProducts,
} from "@/lib/catalog/db";

/** Refresh crawlable catalog links after publishes without a full redeploy. */
export const revalidate = 3600;

/**
 * Server shell: crawlable product/brand links in HTML + interactive client grid.
 * Filter query strings are noindex’d (middleware) and canonicalize to /kolekcija.
 */
export default async function KolekcijaPage() {
  let products: Awaited<ReturnType<typeof listPublishedProducts>> = [];
  try {
    products = await listPublishedProducts();
  } catch (err) {
    if (!(err instanceof CatalogUnavailableError)) throw err;
  }

  const brands = [
    ...new Map(
      products
        .filter((p) => p.brandSlug)
        .map((p) => [p.brandSlug, p.brandDisplayName || p.brandName] as const)
    ).entries(),
  ];

  return (
    <>
      <header className="kolekcija-seo-intro">
        <h1 className="kolekcija-seo-title">Kolekcija</h1>
        <p className="kolekcija-seo-lead">
          Nišni parfumi v Fortis Niche Atelier v Ljubljani. Prebrskaj znamke in
          dišave — osebni prevzem v ateljeju ali dostava po Sloveniji.
        </p>
      </header>

      {brands.length > 0 ? (
        <nav className="kolekcija-seo-brands" aria-label="Znamke v kolekciji">
          <ul>
            {brands.map(([slug, name]) => (
              <li key={slug}>
                <Link href={`/znamka/${encodeURIComponent(slug)}`}>{name}</Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {products.length > 0 ? (
        <nav className="kolekcija-seo-catalog" aria-label="Parfumi v kolekciji">
          <ul>
            {products.map((product) => (
              <li key={product.id}>
                <Link href={`/parfum/${encodeURIComponent(product.slug)}`}>
                  {product.brandName} — {product.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <KolekcijaClient />
    </>
  );
}
