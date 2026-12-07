"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StorefrontProductCard } from "@/components/commerce/StorefrontProductCard";
import { useBatchVariantStock } from "@/components/commerce/useBatchVariantStock";
import type { HomepageBestsellerCard } from "@/lib/catalog/homepage-bestsellers";

export function HomepageBestsellersClient({
  products,
}: {
  products: HomepageBestsellerCard[];
}) {
  const scrollerRef = useRef<HTMLUListElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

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

  const updateNav = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) {
      setCanPrev(false);
      setCanNext(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateNav();
    el.addEventListener("scroll", updateNav, { passive: true });
    const ro = new ResizeObserver(updateNav);
    ro.observe(el);
    window.addEventListener("resize", updateNav);
    return () => {
      el.removeEventListener("scroll", updateNav);
      ro.disconnect();
      window.removeEventListener("resize", updateNav);
    };
  }, [products.length, updateNav]);

  function scrollByPage(direction: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = Math.max(el.clientWidth * 0.9, 200);
    el.scrollBy({ left: direction * amount, behavior: "smooth" });
  }

  return (
    <section
      className="home-bestsellers"
      aria-labelledby="home-bestsellers-heading"
    >
      <div className="home-bestsellers-inner">
        <h2 id="home-bestsellers-heading" className="home-bestsellers-title">
          Najbolj prodajani parfumi
        </h2>

        <div className="home-bestsellers-carousel">
          <button
            type="button"
            className="home-bestsellers-nav home-bestsellers-nav--prev"
            aria-label="Prejšnji parfumi"
            disabled={!canPrev}
            onClick={() => scrollByPage(-1)}
          >
            ‹
          </button>

          <div className="home-bestsellers-viewport">
            <ul
              ref={scrollerRef}
              className="home-bestsellers-track"
              tabIndex={0}
              aria-label="Najbolj prodajani parfumi"
            >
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
          </div>

          <button
            type="button"
            className="home-bestsellers-nav home-bestsellers-nav--next"
            aria-label="Naslednji parfumi"
            disabled={!canNext}
            onClick={() => scrollByPage(1)}
          >
            ›
          </button>
        </div>

        <p className="home-bestsellers-cta-wrap">
          <Link href="/kolekcija" className="home-bestsellers-cta">
            Poglej vse parfume →
          </Link>
        </p>
      </div>
    </section>
  );
}
