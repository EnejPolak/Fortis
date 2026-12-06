"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { formatEurFromCents } from "@/lib/commerce/money";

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
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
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
    setReason("");
    setMsg(null);
    setError(null);
  }, [
    open,
    initialStock,
    initialActive,
    initialSku,
    initialOverrideCents,
    initialShippingWeightGrams,
  ]);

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

  if (!open) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setMsg(null);
    setError(null);

    const stockQty = Number.parseInt(stock, 10);
    if (!Number.isInteger(stockQty) || stockQty < 0) {
      setError("Količina mora biti nenegativno celo število.");
      setPending(false);
      return;
    }

    if (!reason.trim()) {
      setError("Vnesite razlog prilagoditve.");
      setPending(false);
      return;
    }

    const override =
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

    const weightRaw = shippingWeight.trim();
    const shippingWeightGrams =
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

    try {
      const res = await fetch("/api/admin/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId,
          slug,
          stockQuantity: stockQty,
          isActive: active,
          sku: sku.trim() || null,
          unitCents: Number.isFinite(override as number) ? override : null,
          shippingWeightGrams,
          catalogueCents,
          note: reason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setMsg(
        exists
          ? `Posodobljeno · na voljo ${data.available ?? stockQty}`
          : `Ustvarjeno · na voljo ${data.available ?? stockQty}`
      );
      router.refresh();
      setTimeout(() => onClose(), 450);
    } catch {
      setError("Omrežna napaka.");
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
        aria-labelledby="admin-stock-title"
      >
        <div className="admin-panel-header">
          <div>
            <h2 className="admin-panel-title" id="admin-stock-title">
              Uredi zalogo
            </h2>
            <p className="admin-muted" style={{ marginTop: "0.35rem" }}>
              {brand} — {name} · {volumeLabel}
            </p>
          </div>
          <button
            type="button"
            className="admin-panel-close"
            aria-label="Zapri"
            onClick={() => !pending && onClose()}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={onSubmit} style={{ display: "grid", gap: "1rem" }}>
          <div className="admin-status-card">
            <span>Trenutno</span>
            <strong className="admin-num">
              Na voljo {initialStock}
              {reserved > 0 ? ` · rezervirano ${reserved}` : ""}
            </strong>
            <span className="admin-muted">
              Katalog {formatEurFromCents(catalogueCents)}
              {initialOverrideCents != null
                ? ` · trgovina ${formatEurFromCents(initialOverrideCents)}`
                : ""}
            </span>
          </div>

          {error ? (
            <p className="admin-banner admin-banner--error">{error}</p>
          ) : null}
          {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}

          <label className="admin-field">
            <span className="admin-label">Nova razpoložljiva količina</span>
            <input
              className="admin-input admin-num"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              required
            />
            <span className="admin-helper">
              Ne vključuje aktivnih rezervacij
              {reserved > 0 ? ` (${reserved})` : ""}.
            </span>
          </label>

          <label className="admin-field">
            <span className="admin-label">Razlog prilagoditve</span>
            <input
              className="admin-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="npr. prevzem, inventura, poškodba"
              required
            />
          </label>

          <div
            style={{
              borderTop: "1px solid var(--admin-border)",
              paddingTop: "1rem",
              display: "grid",
              gap: "1rem",
            }}
          >
            <p className="admin-muted" style={{ margin: 0 }}>
              Dodatno
            </p>
            <label className="admin-field">
              <span className="admin-label">SKU</span>
              <input
                className="admin-input"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
              />
            </label>
            <label className="admin-field">
              <span className="admin-label">Cena trgovine (€)</span>
              <input
                className="admin-input admin-num"
                value={overrideEur}
                onChange={(e) => setOverrideEur(e.target.value)}
                placeholder={(catalogueCents / 100).toFixed(2)}
              />
              <span className="admin-helper">
                Prazno = katalog. Če je nastavljena, velja v trgovini.
              </span>
            </label>
            <label className="admin-field">
              <span className="admin-label">Teža za pošiljanje (g)</span>
              <input
                className="admin-input admin-num"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={shippingWeight}
                onChange={(e) => setShippingWeight(e.target.value)}
                placeholder="izdelek + maloprodajna embalaža"
              />
              <span className="admin-helper">
                Prazno = dostava ni na voljo za to različico. Ne izpelji iz ml.
              </span>
            </label>
            <label className="admin-check">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />
              Variant je aktiven
            </label>
          </div>

          <div
            style={{
              display: "flex",
              gap: "0.5rem",
              marginTop: "0.5rem",
              position: "sticky",
              bottom: 0,
              paddingTop: "0.5rem",
              background: "var(--admin-surface)",
            }}
          >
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
              disabled={pending}
              style={{ flex: 1 }}
            >
              {pending ? "Shranjujem…" : "Shrani prilagoditev"}
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
