"use client";

import { FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { formatEurFromCents } from "@/lib/commerce/money";

function parseNonNegInt(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function AdminStockForm({
  variantId,
  slug,
  brand,
  name,
  volumeLabel,
  catalogueCents,
  initialStock,
  initialActive,
  initialSku,
  initialOverrideCents,
  initialShippingWeightGrams = null,
  exists,
  reserved = 0,
  open,
  onClose,
}: {
  variantId: string;
  slug: string;
  brand: string;
  name: string;
  volumeLabel: string;
  catalogueCents: number;
  initialStock: number;
  initialActive: boolean;
  initialSku: string;
  initialOverrideCents: number | null;
  initialShippingWeightGrams?: number | null;
  exists: boolean;
  reserved?: number;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  const [baselineStock, setBaselineStock] = useState(initialStock);
  const [baselineReserved, setBaselineReserved] = useState(reserved);
  const [stock, setStock] = useState(String(initialStock));
  const [active, setActive] = useState(initialActive);
  const [sku, setSku] = useState(initialSku);
  const [overrideEur, setOverrideEur] = useState(
    initialOverrideCents != null ? (initialOverrideCents / 100).toFixed(2) : ""
  );
  const [shippingWeight, setShippingWeight] = useState(
    initialShippingWeightGrams != null
      ? String(initialShippingWeightGrams)
      : ""
  );
  const [note, setNote] = useState("");
  const [advancedTouched, setAdvancedTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resetKey = open
    ? [
        variantId,
        initialStock,
        reserved,
        initialActive,
        initialSku,
        initialOverrideCents ?? "",
        initialShippingWeightGrams ?? "",
      ].join("|")
    : "closed";
  const [appliedResetKey, setAppliedResetKey] = useState(resetKey);

  if (open && appliedResetKey !== resetKey) {
    setAppliedResetKey(resetKey);
    setBaselineStock(initialStock);
    setBaselineReserved(reserved);
    setStock(String(initialStock));
    setActive(initialActive);
    setSku(initialSku);
    setOverrideEur(
      initialOverrideCents != null
        ? (initialOverrideCents / 100).toFixed(2)
        : ""
    );
    setShippingWeight(
      initialShippingWeightGrams != null
        ? String(initialShippingWeightGrams)
        : ""
    );
    setNote("");
    setAdvancedTouched(false);
    setMsg(null);
    setError(null);
  } else if (!open && appliedResetKey !== "closed") {
    setAppliedResetKey("closed");
  }

  useEffect(() => {
    if (!open) return;
    // Focus close control for accessibility when the drawer opens.
    requestAnimationFrame(() => closeRef.current?.focus());
  }, [open, resetKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, pending]);

  const stockQty = parseNonNegInt(stock);
  const physical = baselineStock + baselineReserved;

  const advancedDirty = useMemo(() => {
    if (!advancedTouched) return false;
    const override =
      overrideEur.trim() === ""
        ? null
        : Math.round(Number.parseFloat(overrideEur.replace(",", ".")) * 100);
    const weightRaw = shippingWeight.trim();
    const weight =
      weightRaw === "" ? null : Number.parseInt(weightRaw, 10);
    return (
      active !== initialActive ||
      (sku.trim() || "") !== (initialSku || "") ||
      override !== initialOverrideCents ||
      weight !== (initialShippingWeightGrams ?? null) ||
      note.trim() !== ""
    );
  }, [
    advancedTouched,
    active,
    initialActive,
    sku,
    initialSku,
    overrideEur,
    initialOverrideCents,
    shippingWeight,
    initialShippingWeightGrams,
    note,
  ]);

  const stockDirty =
    stockQty != null && stockQty !== baselineStock;

  const canSave =
    !pending &&
    stockQty != null &&
    (stockDirty || (advancedTouched && advancedDirty));

  if (!open) return null;

  function bump(delta: number) {
    if (pending) return;
    setMsg(null);
    setError(null);
    setStock((prev) => {
      const current = parseNonNegInt(prev) ?? 0;
      return String(Math.max(0, current + delta));
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending || !canSave || stockQty == null) return;
    setPending(true);
    setMsg(null);
    setError(null);

    let override: number | null = null;
    if (advancedTouched) {
      override =
        overrideEur.trim() === ""
          ? null
          : Math.round(Number.parseFloat(overrideEur.replace(",", ".")) * 100);
      if (
        overrideEur.trim() !== "" &&
        (override == null || !Number.isFinite(override) || override < 0)
      ) {
        setError("Cena ni veljavna.");
        setPending(false);
        return;
      }
    }

    let shippingWeightGrams: number | null | undefined = undefined;
    if (advancedTouched) {
      const weightRaw = shippingWeight.trim();
      shippingWeightGrams =
        weightRaw === "" ? null : Number.parseInt(weightRaw, 10);
      if (
        weightRaw !== "" &&
        (!Number.isInteger(shippingWeightGrams) ||
          (shippingWeightGrams as number) <= 0)
      ) {
        setError("Teža za pošiljanje mora biti pozitivno celo število (g).");
        setPending(false);
        return;
      }
    }

    try {
      const res = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId,
          slug,
          stockQuantity: stockQty,
          expectedAvailable: baselineStock,
          note: note.trim() || null,
          updateAdvanced: advancedTouched && advancedDirty,
          ...(advancedTouched && advancedDirty
            ? {
                isActive: active,
                sku: sku.trim() || null,
                unitCents: Number.isFinite(override as number)
                  ? override
                  : null,
                shippingWeightGrams,
                catalogueCents,
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "STALE_STOCK" && typeof data.available === "number") {
          setBaselineStock(data.available);
          setBaselineReserved(
            typeof data.reserved === "number" ? data.reserved : baselineReserved
          );
          setStock(String(data.available));
          setError(
            data.error ??
              "Zaloga se je medtem spremenila. Preglejte vrednosti in shranite znova."
          );
        } else {
          setError(data.error ?? "Shranjevanje ni uspelo.");
        }
        setPending(false);
        return;
      }

      const nextAvailable =
        typeof data.available === "number" ? data.available : stockQty;
      const nextReserved =
        typeof data.reserved === "number" ? data.reserved : baselineReserved;
      setBaselineStock(nextAvailable);
      setBaselineReserved(nextReserved);
      setStock(String(nextAvailable));
      setNote("");
      setAdvancedTouched(false);
      setMsg(
        exists
          ? `Shranjeno. Na voljo za prodajo: ${nextAvailable}.`
          : `Ustvarjeno. Na voljo za prodajo: ${nextAvailable}.`
      );
      router.refresh();
    } catch {
      setError("Omrežna napaka. Preverite povezavo in poskusite znova.");
    }
    setPending(false);
  }

  return (
    <>
      <button
        type="button"
        className="admin-drawer-backdrop"
        aria-label="Zapri"
        onClick={() => !pending && onClose()}
      />
      <aside
        className="admin-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="admin-panel-header">
          <div>
            <h2 className="admin-panel-title" id={titleId}>
              Uredi zalogo
            </h2>
            <p className="admin-muted" style={{ marginTop: "0.35rem" }}>
              {brand} — {name} · {volumeLabel}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="admin-panel-close"
            aria-label="Zapri"
            onClick={() => !pending && onClose()}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={onSubmit} className="admin-panel-form">
          <div className="admin-panel-scroll">
            {error ? (
              <p className="admin-banner admin-banner--error">{error}</p>
            ) : null}
            {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}

            <label className="admin-field">
              <span className="admin-label">Na voljo za prodajo</span>
              <div className="admin-qty-stepper">
                <button
                  type="button"
                  className="admin-qty-btn"
                  aria-label="Zmanjšaj za 1"
                  disabled={pending || (stockQty ?? 0) <= 0}
                  onClick={() => bump(-1)}
                >
                  −
                </button>
                <input
                  className="admin-input admin-num"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={stock}
                  onChange={(e) => {
                    const next = e.target.value.replace(/[^\d]/g, "");
                    setStock(next);
                    setMsg(null);
                    setError(null);
                  }}
                  required
                  aria-describedby="admin-stock-help"
                />
                <button
                  type="button"
                  className="admin-qty-btn"
                  aria-label="Povečaj za 1"
                  disabled={pending}
                  onClick={() => bump(1)}
                >
                  +
                </button>
              </div>
              <span className="admin-helper" id="admin-stock-help">
                Rezervirani kosi niso vključeni.
              </span>
            </label>

            <dl className="admin-stock-secondary">
              <div>
                <dt className="admin-muted">Fizično</dt>
                <dd className="admin-num">{physical}</dd>
              </div>
              <div>
                <dt className="admin-muted">Rezervirano</dt>
                <dd className="admin-num">{baselineReserved}</dd>
              </div>
              <div>
                <dt className="admin-muted">Katalog</dt>
                <dd className="admin-num">
                  {formatEurFromCents(catalogueCents)}
                </dd>
              </div>
            </dl>

            <details className="admin-details">
              <summary>Dodatne nastavitve</summary>
              <div className="admin-details-body">
                <label className="admin-field">
                  <span className="admin-label">SKU</span>
                  <input
                    className="admin-input"
                    value={sku}
                    onChange={(e) => {
                      setAdvancedTouched(true);
                      setSku(e.target.value);
                    }}
                  />
                </label>
                <label className="admin-field">
                  <span className="admin-label">Cena trgovine (€)</span>
                  <input
                    className="admin-input admin-num"
                    value={overrideEur}
                    onChange={(e) => {
                      setAdvancedTouched(true);
                      setOverrideEur(e.target.value);
                    }}
                    placeholder={(catalogueCents / 100).toFixed(2)}
                  />
                  <span className="admin-helper">
                    Prazno = katalog. Če je nastavljena, velja v trgovini.
                  </span>
                </label>
                <label className="admin-field">
                  <span className="admin-label">Teža paketa (g)</span>
                  <input
                    className="admin-input admin-num"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={shippingWeight}
                    onChange={(e) => {
                      setAdvancedTouched(true);
                      setShippingWeight(e.target.value);
                    }}
                    placeholder="neobvezno"
                  />
                  <span className="admin-helper">
                    Informativno. Dostava Pošta SI je fiksna (€4,90) in ni
                    vezana na to težo.
                  </span>
                </label>
                <label className="admin-check">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => {
                      setAdvancedTouched(true);
                      setActive(e.target.checked);
                    }}
                  />
                  Variant je aktiven
                </label>
                <label className="admin-field">
                  <span className="admin-label">Opomba (neobvezno)</span>
                  <input
                    className="admin-input"
                    value={note}
                    onChange={(e) => {
                      setAdvancedTouched(true);
                      setNote(e.target.value);
                    }}
                    placeholder="npr. inventura, poškodba"
                    maxLength={500}
                  />
                  <span className="admin-helper">
                    Če je prazno, se v dnevnik zapiše »Ročna sprememba zaloge«.
                  </span>
                </label>
              </div>
            </details>
          </div>

          <div className="admin-panel-actions">
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => !pending && onClose()}
              disabled={pending}
            >
              Prekliči
            </button>
            <button
              type="submit"
              className="admin-btn admin-btn--primary"
              disabled={!canSave}
            >
              {pending ? "Shranjujem…" : "Shrani zalogo"}
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
