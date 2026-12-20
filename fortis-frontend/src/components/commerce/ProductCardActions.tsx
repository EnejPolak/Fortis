"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useAddToCartFeedback } from "@/components/cart/AddToCartFeedback";
import { useCart } from "@/components/cart/CartProvider";
import { BackInStockDialog } from "@/components/commerce/BackInStockDialog";
import { formatEurFromCents } from "@/lib/commerce/money";
import { stockAlreadyInCartMessage } from "@/lib/cart/stock-messages";
import {
  classifyProductCardAvailability,
  type ProductCardVariant,
} from "@/lib/commerce/product-card-availability";

type Props = {
  slug: string;
  name: string;
  brand: string;
  imageSrc?: string | null;
  variants: ProductCardVariant[];
  stockByVariant: Record<string, number | null | undefined>;
  stockStatus: "idle" | "loading" | "ready" | "error";
  onRetryStock?: () => void;
  /** Card root — used to locate the product image for fly-to-bag. */
  cardRef?: RefObject<HTMLElement | null>;
};

function BellIcon() {
  return (
    <svg
      className="product-card-bell"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 9a6 6 0 1 1 12 0c0 3.5 1.5 5 2 6H4c.5-1 2-2.5 2-6Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M10 18a2 2 0 0 0 4 0"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="product-card-check"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 12.5 9.5 17 19 7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AddButtonContent({
  pending,
  success,
}: {
  pending: boolean;
  success: boolean;
}) {
  if (pending) return <>Dodajamo …</>;
  if (success) {
    return (
      <>
        <span>Dodano</span>
        <CheckIcon />
      </>
    );
  }
  return <>Dodaj v košarico</>;
}

export function ProductCardActions({
  slug,
  name,
  brand,
  imageSrc = null,
  variants,
  stockByVariant,
  stockStatus,
  onRetryStock,
  cardRef,
}: Props) {
  const { addItem, getLineQuantity, stockByVariant: cartStock } = useCart();
  const { notifySuccess } = useAddToCartFeedback();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyVariantId, setNotifyVariantId] = useState("");
  const liveId = useId();
  const pickerId = useId();
  const successTimer = useRef<number | null>(null);
  const [cardSlug, setCardSlug] = useState(slug);
  if (cardSlug !== slug) {
    setCardSlug(slug);
    setPickerOpen(false);
    setSelectedId("");
    setFeedback("idle");
    setMessage(null);
    setNotifyOpen(false);
  }

  const mergedStock = useMemo(() => {
    const next: Record<string, number | null | undefined> = {
      ...stockByVariant,
    };
    for (const [id, value] of Object.entries(cartStock)) {
      if (value != null) next[id] = value;
    }
    return next;
  }, [stockByVariant, cartStock]);

  const availability = useMemo(
    () =>
      classifyProductCardAvailability(variants, mergedStock, {
        stockReady: stockStatus === "ready",
        stockFailed: stockStatus === "error",
      }),
    [variants, mergedStock, stockStatus]
  );

  useEffect(() => {
    return () => {
      if (successTimer.current) window.clearTimeout(successTimer.current);
    };
  }, []);

  const resolveAvailable = (variantId: string): number | null => {
    const raw = mergedStock[variantId];
    if (raw == null) return null;
    return Math.max(0, raw);
  };

  const remainingFor = (variantId: string): number | null => {
    const available = resolveAvailable(variantId);
    if (available == null) return null;
    return Math.max(0, available - getLineQuantity(variantId));
  };

  const runAdd = (variant: ProductCardVariant) => {
    if (pending) return;
    const available = resolveAvailable(variant.id);
    const remaining = remainingFor(variant.id);
    if (remaining == null || available == null) {
      setFeedback("error");
      setMessage("Zaloge trenutno ni mogoče preveriti.");
      return;
    }
    if (remaining <= 0) {
      setFeedback("error");
      setMessage(
        available === 0
          ? "Izdelek trenutno ni na zalogi."
          : stockAlreadyInCartMessage(getLineQuantity(variant.id), available)
      );
      return;
    }

    setFeedback("idle");
    setMessage(null);
    setPending(true);

    const result = addItem(variant.id, 1, { stock: available });
    if (result.error) {
      setFeedback("error");
      setMessage(result.error);
      setPending(false);
      return;
    }

    const root = cardRef?.current ?? null;
    const sourceEl =
      (root?.querySelector(
        "img, .kolekcija-image, .home-bestsellers-img"
      ) as HTMLElement | null) ?? null;

    notifySuccess({
      lineQuantity: result.lineQuantity ?? getLineQuantity(variant.id),
      itemCount: result.itemCount ?? 0,
      imageSrc: imageSrc || sourceEl?.getAttribute("src"),
      sourceEl,
    });

    setFeedback("success");
    if (successTimer.current) window.clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => {
      setFeedback("idle");
      setMessage(null);
      setPending(false);
    }, 1600);
  };

  const openNotify = (variant: ProductCardVariant) => {
    setNotifyVariantId(variant.id);
    setNotifyOpen(true);
  };

  const notifyVariant =
    variants.find((v) => v.id === notifyVariantId) ?? variants[0] ?? null;

  if (stockStatus === "idle" || stockStatus === "loading" || availability.kind === "loading") {
    return (
      <div className="product-card-actions" aria-busy="true">
        <p className="product-card-actions-note" role="status">
          Preverjam zalogo…
        </p>
      </div>
    );
  }

  if (availability.kind === "unknown" || stockStatus === "error") {
    return (
      <div className="product-card-actions">
        <p className="product-card-actions-note" role="status">
          Zaloge ni mogoče prikazati.
        </p>
        <div className="product-card-actions-row">
          {onRetryStock ? (
            <button
              type="button"
              className="product-card-linkish"
              onClick={onRetryStock}
            >
              Poskusi znova
            </button>
          ) : null}
          <a
            className="product-card-linkish"
            href={`/parfum/${encodeURIComponent(slug)}`}
          >
            Odpri parfum
          </a>
        </div>
      </div>
    );
  }

  if (availability.kind === "inactive") {
    return (
      <div className="product-card-actions">
        <p className="product-card-actions-note" role="status">
          Trenutno ni na voljo.
        </p>
        <a
          className="product-card-linkish"
          href={`/parfum/${encodeURIComponent(slug)}`}
        >
          Odpri parfum
        </a>
      </div>
    );
  }

  if (availability.kind === "sold_out") {
    const soldVariants = availability.variants;
    const singleSold = soldVariants.length === 1;
    return (
      <div className="product-card-actions">
        <p className="product-card-soldout" role="status">
          Trenutno razprodano
        </p>
        {singleSold ? (
          <button
            type="button"
            className="product-card-notify"
            aria-label={`Obvesti me, ko bo ${name} spet na zalogi`}
            onClick={() => openNotify(soldVariants[0])}
          >
            <BellIcon />
            <span>Obvesti me</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              className="product-card-notify"
              aria-expanded={pickerOpen}
              aria-controls={pickerId}
              aria-label={`Izberi prostornino za obvestilo: ${name}`}
              onClick={() => setPickerOpen((v) => !v)}
            >
              <BellIcon />
              <span>Obvesti me</span>
            </button>
            {pickerOpen ? (
              <div
                id={pickerId}
                className="product-card-picker"
                role="group"
                aria-label={`Prostornina za obvestilo — ${name}`}
              >
                {soldVariants.map((variant) => (
                  <button
                    key={variant.id}
                    type="button"
                    className="product-card-picker-option"
                    onClick={() => openNotify(variant)}
                  >
                    <span>{variant.volumeLabel}</span>
                    <span>{formatEurFromCents(variant.unitCents)}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </>
        )}
        {notifyVariant ? (
          <BackInStockDialog
            open={notifyOpen}
            onClose={() => setNotifyOpen(false)}
            variantId={notifyVariant.id}
            productName={name}
            brand={brand}
            volumeLabel={notifyVariant.volumeLabel}
          />
        ) : null}
      </div>
    );
  }

  if (availability.kind === "single") {
    const success = feedback === "success";
    const ariaLabel = pending
      ? `Dodajamo: ${name}`
      : success
        ? `Dodano: ${name}`
        : `Dodaj v košarico: ${name}`;
    return (
      <div className="product-card-actions">
        <button
          type="button"
          className={`product-card-add${success ? " product-card-add--success" : ""}`}
          disabled={pending}
          aria-busy={pending}
          aria-describedby={liveId}
          aria-label={ariaLabel}
          onClick={() => runAdd(availability.variant)}
        >
          <AddButtonContent pending={pending} success={success} />
        </button>
        <p
          id={liveId}
          className={`product-card-feedback${feedback === "error" ? " product-card-feedback--error" : ""}`}
          role={feedback === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          {feedback === "error" ? message : success ? "Dodano" : ""}
        </p>
      </div>
    );
  }

  // multi — explicit volume choice (never silent first/cheapest pick)
  const selected =
    availability.variants.find((v) => v.id === selectedId) ?? null;
  const selectedPurchasable = selected
    ? availability.purchasable.find((v) => v.id === selected.id)
    : null;
  const selectedSoldOut =
    selected != null &&
    !selectedPurchasable &&
    availability.soldOut.some((v) => v.id === selected.id);

  return (
    <div className="product-card-actions">
      <button
        type="button"
        className="product-card-add"
        aria-expanded={pickerOpen}
        aria-controls={pickerId}
        aria-label={`Izberi prostornino: ${name}`}
        onClick={() => setPickerOpen((v) => !v)}
      >
        Izberi prostornino
      </button>

      {pickerOpen ? (
        <div
          id={pickerId}
          className="product-card-picker"
          role="radiogroup"
          aria-label={`Prostornina — ${name}`}
        >
          {availability.variants.map((variant) => {
            const purchasable = availability.purchasable.find(
              (p) => p.id === variant.id
            );
            const soldOut = !purchasable;
            const checked = selectedId === variant.id;
            return (
              <label
                key={variant.id}
                className={`product-card-picker-option${checked ? " product-card-picker-option--selected" : ""}${soldOut ? " product-card-picker-option--unavailable" : ""}`}
              >
                <input
                  type="radio"
                  name={`${pickerId}-volume`}
                  value={variant.id}
                  checked={checked}
                  disabled={soldOut}
                  onChange={() => {
                    setSelectedId(variant.id);
                    setFeedback("idle");
                    setMessage(null);
                  }}
                />
                <span className="product-card-picker-volume">
                  {variant.volumeLabel}
                </span>
                <span className="product-card-picker-price">
                  {formatEurFromCents(variant.unitCents)}
                </span>
                <span className="product-card-picker-stock">
                  {soldOut ? "Ni na zalogi" : "Na zalogi"}
                </span>
              </label>
            );
          })}

          {selectedPurchasable ? (
            <button
              type="button"
              className={`product-card-add product-card-add--confirm${feedback === "success" ? " product-card-add--success" : ""}`}
              disabled={pending}
              aria-busy={pending}
              aria-describedby={liveId}
              aria-label={
                pending
                  ? `Dodajamo: ${name}, ${selectedPurchasable.volumeLabel}`
                  : feedback === "success"
                    ? `Dodano: ${name}, ${selectedPurchasable.volumeLabel}`
                    : `Dodaj v košarico: ${name}, ${selectedPurchasable.volumeLabel}`
              }
              onClick={() => runAdd(selectedPurchasable)}
            >
              <AddButtonContent
                pending={pending}
                success={feedback === "success"}
              />
            </button>
          ) : null}

          {selectedSoldOut && selected ? (
            <button
              type="button"
              className="product-card-notify"
              aria-label={`Obvesti me za ${name}, ${selected.volumeLabel}`}
              onClick={() => openNotify(selected)}
            >
              <BellIcon />
              <span>Obvesti me</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <p
        id={liveId}
        className={`product-card-feedback${feedback === "error" ? " product-card-feedback--error" : ""}`}
        role={feedback === "error" ? "alert" : "status"}
        aria-live="polite"
      >
        {feedback === "error" ? message : feedback === "success" ? "Dodano" : ""}
      </p>

      {notifyVariant ? (
        <BackInStockDialog
          open={notifyOpen}
          onClose={() => setNotifyOpen(false)}
          variantId={notifyVariant.id}
          productName={name}
          brand={brand}
          volumeLabel={notifyVariant.volumeLabel}
        />
      ) : null}
    </div>
  );
}
