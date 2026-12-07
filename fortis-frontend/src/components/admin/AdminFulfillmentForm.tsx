"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

const OPTIONS = [
  { value: "unfulfilled", label: "Neizpolnjeno" },
  { value: "ready", label: "Pripravljeno za prevzem" },
  { value: "shipped", label: "Odposlano" },
  { value: "delivered", label: "Zaključeno" },
  { value: "cancelled", label: "Preklicano" },
] as const;

export function AdminFulfillmentForm({
  orderNumber,
  currentStatus,
  fulfillment,
  trackingUrl: initialTracking,
}: {
  orderNumber: string;
  currentStatus: string;
  fulfillment: string;
  trackingUrl: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(currentStatus);
  const [trackingUrl, setTrackingUrl] = useState(initialTracking);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setMsg(null);
    setError(null);

    try {
      const res = await fetch("/api/admin/orders/fulfillment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber, status, trackingUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Posodobitev ni uspela.");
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
    <form
      onSubmit={onSubmit}
      style={{ display: "grid", gap: "0.85rem" }}
    >
      <label className="admin-field">
        <span className="admin-label">Status</span>
        <select
          className="admin-select"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {fulfillment === "delivery" || status === "shipped" ? (
        <label className="admin-field">
          <span className="admin-label">Sledilna povezava</span>
          <input
            className="admin-input"
            value={trackingUrl}
            onChange={(e) => setTrackingUrl(e.target.value)}
          />
        </label>
      ) : null}
      <button type="submit" className="admin-btn admin-btn--primary" disabled={pending}>
        {pending ? "Shranjujem…" : "Posodobi status"}
      </button>
      {error ? <p className="admin-banner admin-banner--error">{error}</p> : null}
      {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}
    </form>
  );
}
