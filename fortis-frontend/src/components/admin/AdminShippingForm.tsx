"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { formatEurFromCents } from "@/lib/commerce/money";
import { POSTA_SI_DOMESTIC_FLAT_CENTS } from "@/lib/commerce/shipping";

export function AdminShippingForm({
  liveGateOpen,
  initialEnabled,
  initialEnabledInTest,
  initialEffectiveAt,
}: {
  liveGateOpen: boolean;
  initialEnabled: boolean;
  initialEnabledInTest: boolean;
  initialEffectiveAt: string | null;
}) {
  const router = useRouter();
  const [enabledInTest, setEnabledInTest] = useState(initialEnabledInTest);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [effectiveAt, setEffectiveAt] = useState(
    initialEffectiveAt
      ? new Date(initialEffectiveAt).toISOString().slice(0, 16)
      : ""
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setMsg(null);

    try {
      const res = await fetch("/api/admin/shipping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transportPackagingGrams: null,
          enabledInTest,
          enabled,
          effectiveAt: effectiveAt
            ? new Date(effectiveAt).toISOString()
            : null,
          brackets: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setMsg("Nastavitve dostave so shranjene.");
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
    }
    setPending(false);
  }

  return (
    <form
      onSubmit={onSubmit}
      className="admin-section"
      style={{ display: "grid", gap: "1.25rem" }}
    >
      <div className="admin-status-card">
        <span>Tarifa za stranke</span>
        <strong>
          Pošta Slovenije (SI) · {formatEurFromCents(POSTA_SI_DOMESTIC_FLAT_CENTS)}
        </strong>
        <span className="admin-muted">
          Fiksna cena v kodi ({POSTA_SI_DOMESTIC_FLAT_CENTS} centov). Težinski
          razredi za to storitev niso v uporabi.
        </span>
      </div>

      <div className="admin-status-card">
        <span>Živa dostava (env)</span>
        <strong>
          {liveGateOpen
            ? "SHIPPING_DELIVERY_ENABLED=true"
            : "SHIPPING_DELIVERY_ENABLED ni vklopljen"}
        </strong>
        <span className="admin-muted">
          Produkcija zahteva env + spodnji stikalo »Omogoči v produkciji«.
        </span>
      </div>

      {error ? <p className="admin-banner admin-banner--error">{error}</p> : null}
      {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}

      <label className="admin-check">
        <input
          type="checkbox"
          checked={enabledInTest}
          onChange={(e) => setEnabledInTest(e.target.checked)}
        />
        Omogoči v Stripe test načinu
      </label>

      <label className="admin-check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          disabled={!liveGateOpen}
        />
        Omogoči v produkciji (zahteva SHIPPING_DELIVERY_ENABLED)
      </label>

      <label className="admin-field">
        <span className="admin-label">Veljavnost od (neobvezno)</span>
        <input
          className="admin-input"
          type="datetime-local"
          value={effectiveAt}
          onChange={(e) => setEffectiveAt(e.target.value)}
        />
      </label>

      <button
        type="submit"
        className="admin-btn admin-btn--primary"
        disabled={pending}
        style={{ justifySelf: "start" }}
      >
        {pending ? "Shranjujem…" : "Shrani dostavo"}
      </button>
    </form>
  );
}
