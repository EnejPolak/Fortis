import Link from "next/link";
import {
  getHomepageBestsellerCards,
  type HomepageBestsellerCard,
} from "@/lib/catalog/homepage-bestsellers";

function BestsellerCard({ product }: { product: HomepageBestsellerCard }) {
  return (
    <Link
      href={`/parfum/${encodeURIComponent(product.slug)}`}
      className="home-bestsellers-card"
    >
      <span className="home-bestsellers-media">
        {product.imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- catalogue URLs from storage
          <img
            className="home-bestsellers-img"
            src={product.imageSrc}
            alt={product.alt}
            width={320}
            height={400}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className="home-bestsellers-img-empty" aria-hidden="true" />
        )}
      </span>
      <span className="home-bestsellers-info">
        <span className="home-bestsellers-brand">{product.brand}</span>
        <span className="home-bestsellers-name">{product.name}</span>
        {product.volumeLabel ? (
          <span className="home-bestsellers-volume">{product.volumeLabel}</span>
        ) : null}
        {product.priceLabel ? (
          <span className="home-bestsellers-price">{product.priceLabel}</span>
        ) : null}
        {product.soldOut ? (
          <span className="home-bestsellers-soldout">Trenutno ni na zalogi.</span>
        ) : null}
      </span>
    </Link>
  );
}

export async function HomepageBestsellers() {
  const products = await getHomepageBestsellerCards();
  if (!products.length) return null;

  return (
    <section
      className="home-bestsellers"
      aria-labelledby="home-bestsellers-heading"
    >
      <div className="home-bestsellers-inner">
        <h2 id="home-bestsellers-heading" className="home-bestsellers-title">
          Najbolj prodajani parfumi
        </h2>
        <ul className="home-bestsellers-grid">
          {products.map((product) => (
            <li key={product.slug} className="home-bestsellers-item">
              <BestsellerCard product={product} />
            </li>
          ))}
        </ul>
        <p className="home-bestsellers-cta-wrap">
          <Link href="/kolekcija" className="home-bestsellers-cta">
            Poglej vse parfume →
          </Link>
        </p>
      </div>
    </section>
  );
}
