"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export type AccountStockAlert = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  brand: string;
  volumeLabel: string;
  status: string;
  createdAt: string;
};

const STATUS_LABEL: Record<string, string> = {
  pending_confirmation: "Čaka na potrditev e-pošte",
  active: "Čaka na zalogo",
  notified: "Obveščeno",
  cancelled: "Preklicano",
};

export function StockAlertsList({ items }: { items: AccountStockAlert[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!items.length) {
    return (
      <div>
        <p className="shop-lead">Nimate aktivnih obvestil o zalogi.</p>
        <Link href="/kolekcija" className="shop-secondary">
          Pojdi v kolekcijo
        </Link>
      </div>
    );
  }

  async function cancel(id: string) {
    setError(null);
    setPendingId(id);
    try {
      const res = await fetch("/api/stock-alerts/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscriptionId: id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Preklic ni uspel.");
        setPendingId(null);
        return;
      }
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setError("Omrežna napaka.");
    }
    setPendingId(null);
  }

  return (
    <div>
      <p className="shop-lead">
        Obvestila o zalogi niso marketinška naročnina. Prekličete jih lahko
        kadarkoli.
      </p>
      {error ? (
        <p className="shop-banner shop-banner--error" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="order-list">
        {items.map((item) => {
          const canCancel =
            item.status === "active" || item.status === "pending_confirmation";
          return (
            <li key={item.id} className="order-list-item stock-alert-item">
              <div>
                <Link
                  href={`/parfum/${encodeURIComponent(item.productSlug)}?variant=${encodeURIComponent(item.variantId)}`}
                  className="order-list-id"
                >
                  {item.brand} — {item.productName}
                </Link>
                <span className="order-list-meta">
                  {item.volumeLabel} ·{" "}
                  {STATUS_LABEL[item.status] ?? item.status} ·{" "}
                  {new Date(item.createdAt).toLocaleDateString("sl-SI")}
                </span>
              </div>
              {canCancel ? (
                <button
                  type="button"
                  className="shop-secondary"
                  disabled={isPending || pendingId === item.id}
                  onClick={() => cancel(item.id)}
                >
                  {pendingId === item.id ? "Preklicujem…" : "Prekliči"}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
