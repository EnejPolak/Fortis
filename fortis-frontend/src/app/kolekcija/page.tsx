"use client";

import { Footer } from "@/components/footer/Footer";
import { CollectionFilters } from "@/components/kolekcija/CollectionFilters";
import { KolekcijaBrandHeader } from "@/components/kolekcija/KolekcijaBrandHeader";
import { KolekcijaCollectionTransition } from "@/components/kolekcija/KolekcijaCollectionTransition";
import { useKolekcijaFilterUrl } from "@/components/kolekcija/useKolekcijaFilterUrl";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { usePublishedCatalog } from "@/components/catalog/CatalogProvider";
import { groupKolekcijaItemsByBrand } from "@/data/kolekcija-brands";
import {
  filterKolekcijaItems,
  getBrandFilterOptions,
} from "@/lib/kolekcija-filter";
import { formatEurFromCents } from "@/lib/commerce/money";
import type { KolekcijaItem } from "@/data/parfumi";
import type { ScentFamilySlug } from "@/data/scent-families";
import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useMemo } from "react";

const ROW_SIZE = 3;

function chunkRows(items: KolekcijaItem[]) {
  return Array.from({ length: Math.ceil(items.length / ROW_SIZE) }, (_, i) =>
    items.slice(i * ROW_SIZE, (i + 1) * ROW_SIZE)
  );
}

function KolekcijaPageContent() {
  const { filters, setFilters } = useKolekcijaFilterUrl();
  const { products, ready, error, refresh } = usePublishedCatalog();

  const items: KolekcijaItem[] = useMemo(
    () =>
      products.map((p) => ({
        slug: p.slug,
        imageSrc: p.imageSrc,
        alt: p.alt,
        brand: p.brand,
        name: p.name,
        imageClassName: p.imageClassName ?? undefined,
        families: p.families as ScentFamilySlug[],
      })),
    [products]
  );

  const priceBySlug = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const p of products) map.set(p.slug, p.priceCentsMin);
    return map;
  }, [products]);

  const brandMetaByName = useMemo(() => {
    const map = new Map<
      string,
      { displayName: string; logo?: string; tagline?: string }
    >();
    for (const p of products) {
      if (!map.has(p.brand)) {
        map.set(p.brand, {
          displayName: p.brandDisplayName || p.brand.toUpperCase(),
          logo: p.brandLogoPath ?? undefined,
        });
      }
    }
    return map;
  }, [products]);

  const brandOptions = useMemo(() => {
    const displayNameByBrand = new Map(
      [...brandMetaByName.entries()].map(([brand, meta]) => [
        brand,
        meta.displayName,
      ])
    );
    return getBrandFilterOptions(items, displayNameByBrand);
  }, [items, brandMetaByName]);

  const filteredItems = useMemo(
    () => filterKolekcijaItems(items, filters),
    [filters, items]
  );

  const brandGroups = useMemo(
    () => groupKolekcijaItemsByBrand(filteredItems, brandMetaByName),
    [filteredItems, brandMetaByName]
  );

  const prioritySlugs = useMemo(() => {
    const firstGroup = brandGroups[0];
    if (!firstGroup) return new Set<string>();
    return new Set(firstGroup.items.slice(0, ROW_SIZE).map((item) => item.slug));
  }, [brandGroups]);

  const filterKey = `${filters.brands.join(",")}|${filters.families.join(",")}`;

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    if (!hash) return;

    const scrollToEl = () => {
      const el = document.getElementById(hash);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    };

    scrollToEl();
    const t = setTimeout(scrollToEl, 100);
    return () => clearTimeout(t);
  }, [filterKey]);

  if (!ready) {
    return (
      <div className="site-content">
        <main className="kolekcija-page">
          <p className="kolekcija-filter-empty-text">Nalagam kolekcijo…</p>
        </main>
      </div>
    );
  }

  if (error) {
    return (
      <div className="site-content">
        <main className="kolekcija-page">
          <div className="kolekcija-filter-empty">
            <p className="kolekcija-filter-empty-text">{error}</p>
            <button
              type="button"
              className="kolekcija-filter-empty-reset"
              onClick={() => refresh()}
            >
              Poskusi znova
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <>
      <div className="site-content">
        <main className="kolekcija-page">
          <CollectionFilters
            filters={filters}
            onChange={setFilters}
            brandOptions={brandOptions}
            resultCount={filteredItems.length}
          />

          <div key={filterKey} className="kolekcija-results">
            {brandGroups.length === 0 ? (
              <div className="kolekcija-filter-empty">
                <p className="kolekcija-filter-empty-text">
                  Noben parfum ne ustreza izbranim filtrom.
                </p>
                <button
                  type="button"
                  className="kolekcija-filter-empty-reset"
                  onClick={() => setFilters({ brands: [], families: [] })}
                >
                  Ponastavi filtre
                </button>
              </div>
            ) : null}

            {brandGroups.map((group, brandIndex) => {
              const rows = chunkRows(group.items);
              const isFirstVisibleSection = brandIndex === 0;

              return (
                <section
                  key={group.brand}
                  className="kolekcija-brand-section"
                  aria-label={group.meta.displayName}
                >
                  {!isFirstVisibleSection ? <KolekcijaCollectionTransition /> : null}
                  <KolekcijaBrandHeader meta={group.meta} />
                  <div className="kolekcija-brand-products">
                    {rows.map((rowItems, rowIndex) => (
                      <div key={`${group.brand}-${rowIndex}`} className="kolekcija-row">
                        {rowItems.map((item) => {
                          const priceCents = priceBySlug.get(item.slug);
                          return (
                            <Link
                              key={item.slug}
                              id={item.slug}
                              href={`/parfum/${item.slug}`}
                              className="kolekcija-item-wrap"
                            >
                              <span className="kolekcija-image-wrap">
                                {item.imageSrc.includes("%23") ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={item.imageSrc}
                                    alt={item.alt}
                                    width={437}
                                    height={437}
                                    className={item.imageClassName ?? "kolekcija-image"}
                                  />
                                ) : (
                                  <Image
                                    src={item.imageSrc}
                                    alt={item.alt}
                                    width={437}
                                    height={437}
                                    className={item.imageClassName ?? "kolekcija-image"}
                                    priority={prioritySlugs.has(item.slug)}
                                  />
                                )}
                              </span>
                              <span className="kolekcija-card-info">
                                <span className="kolekcija-card-name">{item.name}</span>
                                {priceCents != null ? (
                                  <span className="kolekcija-card-price">
                                    {formatEurFromCents(priceCents)}
                                  </span>
                                ) : null}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </main>
        <NewsletterSignup />
      </div>
      <Footer />
    </>
  );
}

export default function KolekcijaPage() {
  return (
    <Suspense fallback={null}>
      <KolekcijaPageContent />
    </Suspense>
  );
}
