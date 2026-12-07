"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AccountThumb } from "@/components/account/AccountThumb";

export type AccountStockAlert = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  brand: string;
  volumeLabel: string;
  status: string;
  createdAt: string;
  imageSrc: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  pending_confirmation: "Čaka na potrditev e-pošte",
  active: "Aktivno",
  notified: "Obveščeno",
  cancelled: "Preklicano",
};

export function StockAlertsList({
  items,
  loadError,
}: {
  items: AccountStockAlert[];
  loadError?: boolean;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (loadError) {
    return (
      <p className="shop-banner shop-banner--error" role="alert">
        Obvestil trenutno ni mogoče naložiti. Poskusi znova kasneje.
      </p>
    );
  }

  if (!items.length) {
    return (
      <div className="account-empty">
        <p className="account-body">Trenutno ne čakaš na noben parfum.</p>
        <p className="account-note">
          Pri razprodanem parfumu izberi »Obvesti me« in javimo ti, ko bo spet na
          zalogi.
        </p>
        <Link href="/kolekcija" className="shop-primary account-empty-cta">
          Razišči kolekcijo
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
      <p className="account-note">
        Obvestilo ne rezervira zaloge. Prekličeš ga lahko kadarkoli, neodvisno od
        stanja izdelka.
      </p>
      {error ? (
        <p className="shop-banner shop-banner--error" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="account-alert-list">
        {items.map((item) => {
          const canCancel =
            item.status === "active" || item.status === "pending_confirmation";
          const href = `/parfum/${encodeURIComponent(item.productSlug)}?variant=${encodeURIComponent(item.variantId)}`;
          return (
            <li key={item.id} className="account-alert-card">
              <AccountThumb
                src={item.imageSrc}
                alt={item.productName}
                size="md"
              />
              <div className="account-alert-copy">
                {item.brand ? (
                  <p className="account-line-brand">{item.brand}</p>
                ) : null}
                <Link href={href} className="account-alert-name">
                  {item.productName}
                </Link>
                <p className="account-order-meta">
                  {item.volumeLabel}
                  {" · "}
                  {STATUS_LABEL[item.status] ?? item.status}
                </p>
                <div className="account-alert-actions">
                  <Link href={href} className="shop-secondary">
                    Odpri izdelek
                  </Link>
                  {canCancel ? (
                    <button
                      type="button"
                      className="shop-secondary"
                      disabled={isPending || pendingId === item.id}
                      onClick={() => cancel(item.id)}
                    >
                      {pendingId === item.id
                        ? "Preklicujem…"
                        : "Prekliči obvestilo"}
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
