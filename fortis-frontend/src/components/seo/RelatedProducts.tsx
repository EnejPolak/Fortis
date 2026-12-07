import Link from "next/link";
import { CatalogImage } from "@/components/catalog/CatalogImage";
import type { CatalogProduct } from "@/lib/catalog/types";

type Props = {
  products: CatalogProduct[];
  heading?: string;
};

/** Server-rendered related products — crawlable links, no fabricated claims. */
export function RelatedProducts({
  products,
  heading = "Drugi parfumi te znamke",
}: Props) {
  if (!products.length) return null;

  return (
    <section className="related-products" aria-labelledby="related-products-heading">
      <h2 id="related-products-heading" className="related-products-title">
        {heading}
      </h2>
      <ul className="related-products-list">
        {products.map((product) => (
          <li key={product.id}>
            <Link
              href={`/parfum/${encodeURIComponent(product.slug)}`}
              className="related-products-card"
            >
              <CatalogImage
                src={product.imageSrc}
                alt={product.alt || `${product.name} – ${product.brandName}`}
                width={320}
                height={400}
                className="related-products-image"
              />
              <span className="related-products-copy">
                <span className="related-products-brand">{product.brandName}</span>
                <span className="related-products-name">{product.name}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
