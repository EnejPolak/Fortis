"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ProductCardActions } from "@/components/commerce/ProductCardActions";
import type { ProductCardVariant } from "@/lib/commerce/product-card-availability";

export type StorefrontProductCardProps = {
  appearance: "kolekcija" | "bestsellers";
  slug: string;
  name: string;
  brand: string;
  priceLabel: string | null;
  volumeLabel?: string | null;
  image: ReactNode;
  variants: ProductCardVariant[];
  stockByVariant: Record<string, number | null | undefined>;
  stockStatus: "idle" | "loading" | "ready" | "error";
  onRetryStock?: () => void;
  /** Anchor id for kolekcija deep links */
  id?: string;
};

export function StorefrontProductCard({
  appearance,
  slug,
  name,
  brand,
  priceLabel,
  volumeLabel = null,
  image,
  variants,
  stockByVariant,
  stockStatus,
  onRetryStock,
  id,
}: StorefrontProductCardProps) {
  const href = `/parfum/${encodeURIComponent(slug)}`;
  const isHome = appearance === "bestsellers";

  return (
    <article
      id={id}
      className={isHome ? "home-bestsellers-card" : "kolekcija-item-wrap"}
    >
      <Link
        href={href}
        className={
          isHome ? "home-bestsellers-media-link" : "kolekcija-image-link"
        }
        aria-label={`${brand} — ${name}`}
      >
        {isHome ? (
          <span className="home-bestsellers-media">{image}</span>
        ) : (
          <span className="kolekcija-image-wrap">{image}</span>
        )}
      </Link>

      <div
        className={
          isHome ? "home-bestsellers-info" : "kolekcija-card-info"
        }
      >
        {isHome ? (
          <Link href={href} className="home-bestsellers-text-link">
            <span className="home-bestsellers-brand">{brand}</span>
            <span className="home-bestsellers-name">{name}</span>
            {volumeLabel ? (
              <span className="home-bestsellers-volume">{volumeLabel}</span>
            ) : null}
          </Link>
        ) : (
          <Link href={href} className="kolekcija-card-name-link">
            <span className="kolekcija-card-name">{name}</span>
          </Link>
        )}

        {priceLabel ? (
          <span
            className={
              isHome ? "home-bestsellers-price" : "kolekcija-card-price"
            }
          >
            {priceLabel}
          </span>
        ) : null}

        <ProductCardActions
          slug={slug}
          name={name}
          brand={brand}
          variants={variants}
          stockByVariant={stockByVariant}
          stockStatus={stockStatus}
          onRetryStock={onRetryStock}
        />
      </div>
    </article>
  );
}
