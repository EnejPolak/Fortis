"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { QuantityStepper } from "@/components/cart/QuantityStepper";
import { useCart } from "@/components/cart/CartProvider";
import { usePublishedCatalog } from "@/components/catalog/CatalogProvider";
import { formatEurFromCents } from "@/lib/commerce/money";
import { CART_MAX_LINE_QTY } from "@/lib/cart/types";
import type { SellableProduct } from "@/lib/commerce/catalog";

type PurchaseBlockProps = {
  slug: string;
  /** Server-provided sellable product (authoritative). */
  initialProduct?: SellableProduct | null;
};

export function PurchaseBlock({ slug, initialProduct = null }: PurchaseBlockProps) {
  const { products, ready: catalogReady } = usePublishedCatalog();
  const product = useMemo<SellableProduct | null>(() => {
    if (initialProduct) return initialProduct;
    const card = products.find((p) => p.slug === slug);
    if (!card || !card.variants.length) return null;
    return {
      slug: card.slug,
      name: card.name,
      brand: card.brand,
      imageSrc: card.imageSrc,
      concentration: card.metaConcentration,
      variants: card.variants.map((v) => ({
        id: v.id,
        slug: card.slug,
        volumeLabel: v.volumeLabel,
        volumeKey: v.volumeLabel.replace(/\s+/g, "").toLowerCase(),
        unitCents: v.unitCents,
        currency: "eur" as const,
      })),
      isSellable: true,
    };
  }, [initialProduct, products, slug]);

  const { addItem, openCart, stockByVariant } = useCart();
  const [localStock, setLocalStock] = useState<Record<string, number | null>>({});
  const [stockReady, setStockReady] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState(
    () => product?.variants[0]?.id ?? ""
  );
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const qtyId = useId();
  const variantGroupId = useId();

  useEffect(() => {
    setSelectedVariantId(product?.variants[0]?.id ?? "");
    setQuantity(1);
    setStatus("idle");
    setMessage(null);
    setStockReady(false);
  }, [slug, product?.variants]);

  useEffect(() => {
    if (!product?.isSellable) return;
    const ids = product.variants.map((v) => v.id);
    let cancelled = false;
    fetch(`/api/commerce/stock?ids=${encodeURIComponent(ids.join(","))}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.stock) {
          if (!cancelled) {
            const zero: Record<string, number | null> = {};
            for (const id of ids) zero[id] = 0;
            setLocalStock(zero);
            setStockReady(true);
          }
          return;
        }
        setLocalStock(data.stock);
        setStockReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          const zero: Record<string, number | null> = {};
          for (const id of ids) zero[id] = 0;
          setLocalStock(zero);
          setStockReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [product]);

  if (!catalogReady && !initialProduct) {
    return (
      <div className="purchase-block purchase-block--unavailable">
        <p className="purchase-block-note">Nalagam možnosti nakupa…</p>
      </div>
    );
  }

  if (!product || !product.isSellable) {
    return (
      <div className="purchase-block purchase-block--unavailable">
        <p className="purchase-block-note">
          Ta dišava trenutno ni na voljo za spletni nakup.
        </p>
      </div>
    );
  }

  const variant =
    product.variants.find((v) => v.id === selectedVariantId) ??
    product.variants[0];
  const multi = product.variants.length > 1;

  // Prefer live cart stock, then local fetch. null/undefined = treat as unavailable.
  const resolvedStock = (id: string): number => {
    const fromCart = stockByVariant[id];
    const fromLocal = localStock[id];
    const value = fromCart ?? fromLocal;
    if (value == null) return stockReady ? 0 : -1; // -1 = still loading
    return Math.max(0, value);
  };

  const stock = resolvedStock(variant.id);
  const loading = !stockReady || stock < 0;
  const max =
    loading || stock <= 0
      ? 0
      : Math.max(0, Math.min(CART_MAX_LINE_QTY, stock));
  const unavailable = !loading && max <= 0;
  const qtyValue = Math.min(quantity, Math.max(1, max || 1));

  const availabilityNote = loading
    ? "Preverjam zalogo…"
    : unavailable
      ? "Trenutno ni na zalogi. Pišite nam za razpoložljivost v ateljeju."
      : null;

  const onAdd = () => {
    if (pending || unavailable || loading) return;
    setStatus("idle");
    setMessage(null);
    startTransition(() => {
      const result = addItem(variant.id, qtyValue);
      if (result.error) {
        setStatus("error");
        setMessage(result.error);
        return;
      }
      setStatus("success");
      setMessage("Dodano v košarico.");
      openCart();
    });
  };

  return (
    <div className="purchase-block">
      <div className="purchase-summary">
        {multi ? (
          <fieldset className="purchase-variants">
            <legend className="sr-only">Prostornina</legend>
            <div
              className="purchase-variant-list"
              role="radiogroup"
              aria-label="Prostornina"
            >
              {product.variants.map((v) => {
                const vStock = resolvedStock(v.id);
                const soldOut = stockReady && vStock <= 0;
                const selected = v.id === variant.id;
                return (
                  <label
                    key={v.id}
                    className={`purchase-variant${selected ? " purchase-variant--selected" : ""}${soldOut ? " purchase-variant--unavailable" : ""}`}
                  >
                    <input
                      type="radio"
                      name={variantGroupId}
                      value={v.id}
                      checked={selected}
                      disabled={soldOut}
                      onChange={() => {
                        setSelectedVariantId(v.id);
                        setQuantity(1);
                        setStatus("idle");
                        setMessage(null);
                      }}
                    />
                    <span>{v.volumeLabel}</span>
                    {soldOut ? (
                      <span className="purchase-variant-badge">Ni na zalogi</span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <p className="purchase-summary-volume">{variant.volumeLabel}</p>
        )}
        <p className="parfum-price parfum-price--detail purchase-price" aria-live="polite">
          {unavailable ? "Ni na zalogi" : formatEurFromCents(variant.unitCents)}
        </p>
      </div>

      {availabilityNote ? (
        <p className="purchase-block-note" role="status">
          {availabilityNote}
        </p>
      ) : null}

      <div className="purchase-actions">
        <div className="purchase-qty">
          <label htmlFor={qtyId} className="sr-only">
            Količina
          </label>
          <QuantityStepper
            id={qtyId}
            className="qty-stepper--purchase"
            value={qtyValue}
            max={Math.max(1, max)}
            disabled={unavailable || pending || loading}
            onChange={(next) => {
              setQuantity(next);
              setStatus("idle");
              setMessage(null);
            }}
          />
        </div>
        <button
          type="button"
          className="purchase-add btn-commerce-primary"
          disabled={unavailable || pending || loading}
          aria-busy={pending || loading}
          onClick={onAdd}
        >
          <span className="purchase-add-label">
            {pending
              ? "Dodajam…"
              : loading
                ? "Preverjam…"
                : unavailable
                  ? "Ni na zalogi"
                  : "Dodaj v košarico"}
          </span>
        </button>
      </div>

      <div className="purchase-feedback">
        {status === "error" && message ? (
          <p className="purchase-feedback-msg purchase-feedback-msg--error" role="alert">
            {message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
