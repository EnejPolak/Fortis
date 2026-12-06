"use client";

import Link from "next/link";
import { useMemo } from "react";
import { StorefrontProductCard } from "@/components/commerce/StorefrontProductCard";
import { useBatchVariantStock } from "@/components/commerce/useBatchVariantStock";
import type { HomepageBestsellerCard } from "@/lib/catalog/homepage-bestsellers";

export function HomepageBestsellersClient({
  products,
}: {
  products: HomepageBestsellerCard[];
}) {
  const variantIds = useMemo(
    () => products.flatMap((p) => p.variants.map((v) => v.id)),
    [products]
  );
  const initialStock = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const product of products) {
      for (const [id, qty] of Object.entries(product.stock)) {
        map[id] = qty;
      }
    }
    return map;
  }, [products]);

  const { stock, status, retry } = useBatchVariantStock(variantIds);

  const resolvedStock = useMemo(
    () => ({ ...initialStock, ...stock }),
    [initialStock, stock]
  );

  // SSR stock is authoritative for first paint; soft refresh may still be loading.
  const stockStatus =
    status === "error"
      ? "error"
      : status === "ready"
        ? "ready"
        : Object.keys(initialStock).length
          ? "ready"
          : status === "idle"
            ? "loading"
            : status;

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
              <StorefrontProductCard
                appearance="bestsellers"
                slug={product.slug}
                name={product.name}
                brand={product.brand}
                priceLabel={product.priceLabel}
                volumeLabel={product.volumeLabel}
                imageSrc={product.imageSrc}
                variants={product.variants}
                stockByVariant={resolvedStock}
                stockStatus={stockStatus}
                onRetryStock={retry}
                image={
                  product.imageSrc ? (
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
                    <span
                      className="home-bestsellers-img-empty"
                      aria-hidden="true"
                    />
                  )
                }
              />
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
