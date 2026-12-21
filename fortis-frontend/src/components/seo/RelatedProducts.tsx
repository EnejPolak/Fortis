import Link from "next/link";
import { CatalogImage } from "@/components/catalog/CatalogImage";
import { formatStorefrontPriceLabel } from "@/lib/catalog/homepage-bestsellers";
import type { RelatedScentCandidate } from "@/lib/catalog/scent-similarity";

type Props = {
  items: RelatedScentCandidate[];
};

/** Server-rendered scent-similar recommendations — crawlable, no fabricated claims. */
export function RelatedProducts({ items }: Props) {
  if (!items.length) return null;

  return (
    <section
      className="related-products"
      aria-labelledby="related-products-heading"
    >
      <header className="related-products-header">
        <h2 id="related-products-heading" className="related-products-title">
          V podobnem dišavnem svetu
        </h2>
        <p className="related-products-lead">
          Raziščite dišave s sorodnimi notami in značajem.
        </p>
      </header>
      <ul className="related-products-list">
        {items.map(({ product }) => {
          const min = product.priceCentsMin;
          const max = product.priceCentsMax;
          const priceLabel =
            min != null && max != null
              ? formatStorefrontPriceLabel(min, max)
              : null;

          return (
            <li key={product.id}>
              <Link
                href={`/parfum/${encodeURIComponent(product.slug)}`}
                className="related-products-card"
                prefetch={false}
              >
                <span className="related-products-media">
                  <CatalogImage
                    src={product.imageSrc}
                    alt={product.alt || `${product.name} – ${product.brandName}`}
                    width={480}
                    height={600}
                    sizes="(max-width: 700px) 45vw, 240px"
                    className="related-products-image"
                  />
                </span>
                <span className="related-products-copy">
                  <span className="related-products-brand">
                    {product.brandDisplayName || product.brandName}
                  </span>
                  <span className="related-products-name">{product.name}</span>
                  {priceLabel ? (
                    <span className="related-products-price">{priceLabel}</span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
