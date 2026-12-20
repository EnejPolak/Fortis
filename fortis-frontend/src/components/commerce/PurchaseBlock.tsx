"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { QuantityStepper } from "@/components/cart/QuantityStepper";
import { useAddToCartFeedback } from "@/components/cart/AddToCartFeedback";
import { useCart } from "@/components/cart/CartProvider";
import { usePublishedCatalog } from "@/components/catalog/CatalogProvider";
import { BackInStockDialog } from "@/components/commerce/BackInStockDialog";
import { formatEurFromCents } from "@/lib/commerce/money";
import { CART_MAX_LINE_QTY } from "@/lib/cart/types";
import type { SellableProduct } from "@/lib/commerce/catalog";
import {
  preferredPurchaseVariantId,
  purchaseSelectionKey,
  resolvePurchasePhase,
  resolvePurchaseVariantMode,
} from "@/lib/commerce/purchase-block-state";

type PurchaseBlockProps = {
  slug: string;
  /** Server-provided sellable product (authoritative). */
  initialProduct?: SellableProduct | null;
  /** Prefill from email deep link `?variant=`. */
  initialVariantId?: string | null;
  /** Server-fetched stock map — UI ready on first paint. */
  initialStock?: Record<string, number> | null;
};

export function PurchaseBlock({
  slug,
  initialProduct = null,
  initialVariantId = null,
  initialStock = null,
}: PurchaseBlockProps) {
  const { products, ready: catalogReady, authoritative } = usePublishedCatalog();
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

  const { addItem, getLineQuantity, stockByVariant } = useCart();
  const { notifySuccess } = useAddToCartFeedback();
  const hasServerStock = Boolean(initialStock && Object.keys(initialStock).length);
  const [localStock, setLocalStock] = useState<Record<string, number | null>>(
    () => (initialStock ? { ...initialStock } : {})
  );
  const [stockReady, setStockReady] = useState(() => hasServerStock);
  const preferredVariant = initialVariantId?.trim() ?? "";
  const variantIds = product?.variants.map((v) => v.id) ?? [];
  const selectionKey = purchaseSelectionKey({
    slug,
    preferredVariant,
    variantIds,
    hasInitialStock: hasServerStock,
  });
  const [selectedVariantId, setSelectedVariantId] = useState(() =>
    preferredPurchaseVariantId({ preferredVariant, variantIds })
  );
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [appliedSelectionKey, setAppliedSelectionKey] = useState(selectionKey);
  const successTimer = useRef<number | null>(null);
  const qtyId = useId();
  const variantGroupId = useId();

  if (appliedSelectionKey !== selectionKey) {
    setAppliedSelectionKey(selectionKey);
    setSelectedVariantId(
      preferredPurchaseVariantId({ preferredVariant, variantIds })
    );
    setQuantity(1);
    setStatus("idle");
    setMessage(null);
    setNotifyOpen(false);
    if (initialStock) {
      setLocalStock({ ...initialStock });
      setStockReady(true);
    } else {
      setStockReady(false);
    }
  }

  useEffect(() => {
    return () => {
      if (successTimer.current) window.clearTimeout(successTimer.current);
    };
  }, []);

  // Soft refresh after paint — keep SSR stock visible (no "Preverjam…" flash).
  useEffect(() => {
    if (!product?.isSellable) return;
    const ids = product.variants.map((v) => v.id);
    let cancelled = false;
    fetch(`/api/commerce/stock?ids=${encodeURIComponent(ids.join(","))}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (!data?.stock) {
          if (!hasServerStock) {
            const zero: Record<string, number | null> = {};
            for (const id of ids) zero[id] = 0;
            setLocalStock(zero);
          }
          setStockReady(true);
          return;
        }
        setLocalStock(data.stock);
        setStockReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        if (!hasServerStock) {
          const zero: Record<string, number | null> = {};
          for (const id of ids) zero[id] = 0;
          setLocalStock(zero);
        }
        setStockReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [product, hasServerStock]);

  const phase = resolvePurchasePhase({
    catalogReady,
    initialProduct,
    product,
  });

  if (phase === "loading") {
    return (
      <div className="purchase-block purchase-block--unavailable">
        <p className="purchase-block-note">Nalagam možnosti nakupa…</p>
      </div>
    );
  }

  if (phase === "unavailable" || !product) {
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
  const multi = resolvePurchaseVariantMode(product) === "multi";

  const resolvedStock = (id: string): number => {
    const fromCart = stockByVariant[id];
    const fromLocal = localStock[id];
    const value = fromCart ?? fromLocal;
    if (value == null) return stockReady ? 0 : -1;
    return Math.max(0, value);
  };

  const stock = resolvedStock(variant.id);
  const loading = !stockReady || stock < 0;
  const inCart = getLineQuantity(variant.id);
  const remaining =
    loading || stock < 0 ? 0 : Math.max(0, stock - inCart);
  const max =
    loading || stock <= 0
      ? 0
      : Math.max(0, Math.min(CART_MAX_LINE_QTY, remaining));
  const soldOut = !loading && stock <= 0;
  const cartHoldsAll = !loading && stock > 0 && remaining <= 0;
  const qtyValue = Math.min(quantity, Math.max(1, max || 1));

  const availabilityNote = loading
    ? "Preverjam zalogo…"
    : soldOut
      ? "Trenutno ni na zalogi."
      : cartHoldsAll
        ? stock === 1
          ? "Edini razpoložljivi kos je že v tvoji košarici."
          : `V košarici je že največja možna količina.`
        : null;

  const onAdd = () => {
    if (pending || soldOut || cartHoldsAll || loading) return;
    if (!authoritative) {
      setStatus("error");
      setMessage("Naročila so začasno onemogočena.");
      return;
    }
    setStatus("idle");
    setMessage(null);
    setPending(true);

    const stock =
      stockByVariant[variant.id] ?? localStock[variant.id] ?? null;
    const result = addItem(variant.id, qtyValue, {
      stock: stock == null ? null : Math.max(0, stock),
    });

    if (result.error) {
      setStatus("error");
      setMessage(result.error);
      setPending(false);
      return;
    }

    const sourceEl =
      (document.querySelector(
        ".parfum-detail-gallery-img"
      ) as HTMLElement | null) ?? null;

    notifySuccess({
      lineQuantity: result.lineQuantity ?? getLineQuantity(variant.id),
      itemCount: result.itemCount ?? 0,
      imageSrc: product?.imageSrc ?? null,
      sourceEl,
    });

    setStatus("success");
    setMessage(null);
    if (successTimer.current) window.clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => {
      setStatus("idle");
      setPending(false);
    }, 1600);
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
          {soldOut ? "Ni na zalogi" : formatEurFromCents(variant.unitCents)}
        </p>
      </div>

      {availabilityNote ? (
        <p className="purchase-block-note" role="status">
          {availabilityNote}
        </p>
      ) : null}

      {soldOut ? (
        <div className="purchase-actions">
          <button
            type="button"
            className="purchase-notify btn-commerce-primary"
            onClick={() => setNotifyOpen(true)}
          >
            Obvesti me
          </button>
        </div>
      ) : cartHoldsAll ? null : (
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
              disabled={pending || loading || status === "success"}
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
            disabled={pending || loading}
            aria-busy={pending || loading}
            onClick={onAdd}
          >
            <span className="purchase-add-label">
              {pending && status !== "success"
                ? "Dodajamo …"
                : loading
                  ? "Preverjam…"
                  : status === "success"
                    ? "Dodano ✓"
                    : "Dodaj v košarico"}
            </span>
          </button>
        </div>
      )}

      <div className="purchase-feedback">
        {status === "error" && message ? (
          <p className="purchase-feedback-msg purchase-feedback-msg--error" role="alert">
            {message}
          </p>
        ) : null}
      </div>

      <BackInStockDialog
        open={notifyOpen}
        onClose={() => setNotifyOpen(false)}
        variantId={variant.id}
        productName={product.name}
        brand={product.brand}
        volumeLabel={variant.volumeLabel}
      />
    </div>
  );
}
