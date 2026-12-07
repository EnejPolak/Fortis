"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type FulfillmentConfig = {
  delivery?: {
    enabled?: boolean;
    cents?: number | null;
  };
};

export function AdminConfigForm({ initial }: { initial: unknown }) {
  const router = useRouter();
  const cfg = (initial ?? {}) as FulfillmentConfig;
  const [enabled, setEnabled] = useState(Boolean(cfg.delivery?.enabled));
  const [cents, setCents] = useState(
    cfg.delivery?.cents != null ? String(cfg.delivery.cents) : ""
  );
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setMsg(null);
    setError(null);

    const deliveryCents =
      cents.trim() === "" ? null : Number.parseInt(cents, 10);

    if (enabled && (deliveryCents == null || deliveryCents < 0)) {
      setError("Za omogočeno dostavo vnesite veljavno ceno v centih.");
      setPending(false);
      return;
    }

    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryEnabled: enabled,
          deliveryCents,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setMsg("Shranjeno.");
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.85rem" }}>
      <label className="admin-check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        Omogoči dostavo
      </label>
      <label className="admin-field">
        <span className="admin-label">Cena dostave (centi EUR)</span>
        <input
          className="admin-input admin-num"
          value={cents}
          onChange={(e) => setCents(e.target.value)}
          placeholder="npr. 590"
        />
        <span className="admin-helper">
          Javni checkout lahko še vedno upošteva tudi okoljsko vrednost, če je
          nastavljena.
        </span>
      </label>
      <button
        type="submit"
        className="admin-btn admin-btn--secondary"
        disabled={pending}
      >
        {pending ? "Shranjujem…" : "Shrani dostavo"}
      </button>
      {error ? <p className="admin-banner admin-banner--error">{error}</p> : null}
      {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}
    </form>
  );
}
