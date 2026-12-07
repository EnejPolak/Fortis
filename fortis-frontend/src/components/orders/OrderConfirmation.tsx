"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCart } from "@/components/cart/CartProvider";
import {
  ATELIER_ADDRESS_FULL,
  ATELIER_MAPS_URL,
} from "@/lib/commerce/atelier";
import { confirmationView } from "@/lib/commerce/checkout-payment";
import { formatEurFromCents } from "@/lib/commerce/money";
import { hasVatSnapshot, vatIncludedLabel } from "@/lib/commerce/vat";
import {
  createBrowserSupabase,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

type ConfirmationEmailStatus = "sent" | "queued" | "failed" | null;

type OrderPayload = {
  order: {
    order_number: string;
    full_name: string;
    email: string;
    fulfillment: string;
    shipping_address: {
      fullName?: string;
      line1?: string;
      line2?: string;
      city?: string;
      postalCode?: string;
      country?: string;
    } | null;
    subtotal_cents: number;
    shipping_cents: number;
    tax_cents?: number;
    vat_rate_bps?: number | null;
    vat_included_cents?: number | null;
    total_cents: number;
    payment_status: string;
    fulfillment_status: string;
    tracking_url?: string | null;
    shipping_service_label?: string | null;
    is_account_order?: boolean;
  };
  items: Array<{
    variant_id?: string;
    product_name: string;
    brand: string;
    volume_label: string;
    quantity: number;
    unit_cents?: number;
    line_cents: number;
    image_src?: string | null;
  }>;
  confirmation_email_status?: ConfirmationEmailStatus;
};

function emailCopy(
  status: ConfirmationEmailStatus | undefined,
  email: string
): string {
  if (status === "sent") {
    return `Potrditev naročila smo poslali na ${email}.`;
  }
  if (status === "queued") {
    return `Potrditev naročila pošljemo na ${email}.`;
  }
  if (status === "failed") {
    return "Potrditvene e-pošte trenutno ni bilo mogoče poslati. Podrobnosti naročila so shranjene.";
  }
  return "Shrani številko naročila za morebitna vprašanja.";
}

function ProductThumb({
  src,
  alt,
}: {
  src: string | null | undefined;
  alt: string;
}) {
  const usable =
    typeof src === "string" &&
    src.trim() &&
    !src.startsWith("http://") &&
    !src.includes("localhost");

  if (!usable) {
    return <div className="order-confirm-thumb order-confirm-thumb--empty" aria-hidden="true" />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- order snapshot URLs may be absolute CDN or relative
    <img
      className="order-confirm-thumb-img"
      src={src.trim()}
      alt={alt}
      width={64}
      height={64}
      loading="lazy"
    />
  );
}

export function OrderConfirmation({
  orderNumber,
  token,
}: {
  orderNumber: string;
  token?: string;
}) {
  const { reconcilePaidOrder } = useCart();
  const [data, setData] = useState<OrderPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let cancelled = false;
    const supabase = createBrowserSupabase();
    supabase.auth.getSession().then(({ data: sessionData }) => {
      if (!cancelled) setSignedIn(Boolean(sessionData.session?.user));
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) setSignedIn(Boolean(session?.user));
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    async function load() {
      attempts += 1;
      const qs = new URLSearchParams({ order: orderNumber });
      if (token) qs.set("token", token);
      try {
        const res = await fetch(`/api/orders/status?${qs.toString()}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) {
            setError(json.error ?? "Naročila ni mogoče prikazati.");
            setLoading(false);
          }
          return;
        }
        if (!cancelled) {
          setData(json);
          setLoading(false);
          if (json.order?.payment_status === "paid") {
            const serverItems = Array.isArray(json.items) ? json.items : [];
            reconcilePaidOrder(
              orderNumber,
              serverItems
                .map(
                  (item: {
                    variant_id?: string;
                    quantity: number;
                  }) => ({
                    variantId: item.variant_id ?? "",
                    quantity: item.quantity,
                  })
                )
                .filter((line: { variantId: string }) => line.variantId)
            );
            window.sessionStorage.removeItem("fortis.pendingOrder");
            window.sessionStorage.removeItem("fortis.checkoutIdempotency");
            window.sessionStorage.removeItem("fortis.checkoutAccess");
          } else if (
            json.order?.payment_status === "pending" &&
            attempts < 12
          ) {
            window.setTimeout(load, 1500);
          } else if (
            (json.order?.payment_status === "failed" ||
              json.order?.payment_status === "cancelled") &&
            attempts < 2
          ) {
            window.setTimeout(load, 1500);
          }
        }
      } catch {
        if (!cancelled) {
          setError("Omrežna napaka.");
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [orderNumber, token, reconcilePaidOrder]);

  if (loading && !data) {
    return (
      <div className="order-confirm-loading" role="status">
        <p className="order-confirm-body">Preverjamo plačilo …</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="order-confirm-missing">
        <h1 className="order-confirm-heading">Potrditev naročila</h1>
        <p className="order-confirm-body" role="alert">
          {error ?? "Napaka."}
        </p>
        <div className="order-confirm-actions">
          <Link href="/kolekcija" className="order-confirm-primary">
            Nadaljuj z raziskovanjem
          </Link>
        </div>
      </div>
    );
  }

  const { order, items } = data;
  const view = confirmationView(order.payment_status);
  const paid = view === "paid";
  const checking = view === "checking";
  const showAccountOrders = signedIn && Boolean(order.is_account_order);
  const fulfillmentLabel =
    order.fulfillment === "pickup" ? "Osebni prevzem" : "Dostava";

  const statusHeading = paid
    ? "Hvala za tvoje naročilo."
    : checking
      ? "Preverjamo plačilo."
      : view === "failed"
        ? "Plačilo ni uspelo."
        : view === "cancelled"
          ? "Plačilna seja je potekla."
          : "Potrditev naročila";

  const statusLead = paid
    ? "Plačilo smo prejeli. Tvoje naročilo pripravljamo."
    : checking
      ? "Če ste preverjanje prekinili, se vrnite na blagajno. Ne plačujte znova, če je bilo plačilo že oddano."
      : view === "failed"
        ? "Na blagajni lahko poskusite znova. Novo plačilo se ne sproži s te strani."
        : view === "cancelled"
          ? "Na blagajni lahko začnete znova. Novo plačilo se ne sproži s te strani."
          : "Plačila še ni mogoče potrditi. Osvežite stran čez trenutek.";

  return (
    <div className="order-confirm-layout">
      <div className="order-confirm-main">
        <header className="order-confirm-hero">
          <h1 className="order-confirm-heading">{statusHeading}</h1>
          <p className="order-confirm-body" role="status">
            {statusLead}
          </p>
          <div className="order-confirm-meta">
            <span className="order-confirm-meta-label">Številka naročila</span>
            <span className="order-confirm-meta-value">{order.order_number}</span>
          </div>
        </header>

        {paid ? (
          <>
            <section className="order-confirm-next" aria-labelledby="order-confirm-next-title">
              <h2 id="order-confirm-next-title" className="order-confirm-section-title">
                Kaj sledi?
              </h2>
              {order.fulfillment === "pickup" ? (
                <>
                  <p className="order-confirm-body">
                    Ko bo naročilo pripravljeno za prevzem, te obvestimo po e-pošti.
                  </p>
                  <div className="order-confirm-location">
                    <p className="order-confirm-location-label">Prevzem v ateljeju</p>
                    <p className="order-confirm-location-name">Fortis Niche Atelier</p>
                    <p className="order-confirm-location-address">
                      {ATELIER_ADDRESS_FULL}
                    </p>
                    <a
                      href={ATELIER_MAPS_URL}
                      className="order-confirm-maps"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Pokaži lokacijo <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                </>
              ) : (
                <>
                  <p className="order-confirm-body">
                    Naročilo pripravljamo za odpremo. Ko bo poslano, te obvestimo
                    po e-pošti.
                  </p>
                  {order.shipping_address ? (
                    <div className="order-confirm-location">
                      <p className="order-confirm-location-label">Naslov dostave</p>
                      {order.shipping_address.fullName ? (
                        <p className="order-confirm-location-name">
                          {order.shipping_address.fullName}
                        </p>
                      ) : null}
                      <p className="order-confirm-location-address">
                        {order.shipping_address.line1}
                        {order.shipping_address.line2
                          ? `, ${order.shipping_address.line2}`
                          : ""}
                        <br />
                        {[
                          order.shipping_address.postalCode,
                          order.shipping_address.city,
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      </p>
                    </div>
                  ) : null}
                  {order.tracking_url?.startsWith("https://") ? (
                    <p className="order-confirm-body">
                      <a
                        href={order.tracking_url}
                        className="order-confirm-maps"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Sledi pošiljki <span aria-hidden="true">↗</span>
                      </a>
                    </p>
                  ) : null}
                </>
              )}
            </section>

            <p className="order-confirm-email">{emailCopy(data.confirmation_email_status, order.email)}</p>
          </>
        ) : null}
      </div>

      <aside className="order-confirm-summary" aria-labelledby="order-confirm-summary-title">
        <h2 id="order-confirm-summary-title" className="order-confirm-summary-heading">
          Tvoje naročilo
        </h2>

        <ul className="order-confirm-lines">
          {items.map((item, idx) => (
            <li
              key={`${item.variant_id ?? item.product_name}-${idx}`}
              className="order-confirm-line"
            >
              <div className="order-confirm-thumb-wrap">
                <ProductThumb src={item.image_src} alt={item.product_name} />
              </div>
              <div className="order-confirm-line-copy">
                <p className="order-confirm-line-brand">{item.brand}</p>
                <p className="order-confirm-line-name">{item.product_name}</p>
                <p className="order-confirm-line-meta">
                  {item.volume_label} · Količina {item.quantity}
                </p>
              </div>
              <p className="order-confirm-line-total">
                {formatEurFromCents(item.line_cents)}
              </p>
            </li>
          ))}
        </ul>

        <div className="order-confirm-totals">
          <div className="order-confirm-total-row">
            <span>Znesek izdelkov</span>
            <span>{formatEurFromCents(order.subtotal_cents)}</span>
          </div>
          <div className="order-confirm-total-row">
            <span>
              {order.fulfillment === "pickup" && order.shipping_cents === 0
                ? "Osebni prevzem — brezplačno"
                : fulfillmentLabel}
            </span>
            <span>{formatEurFromCents(order.shipping_cents)}</span>
          </div>
          <div className="order-confirm-total-row order-confirm-total-row--grand">
            <span>Skupaj</span>
            <span>{formatEurFromCents(order.total_cents)}</span>
          </div>
          {hasVatSnapshot(order) ? (
            <div className="order-confirm-total-row order-confirm-total-row--vat">
              <span>{vatIncludedLabel(order.vat_rate_bps!)}</span>
              <span>{formatEurFromCents(order.vat_included_cents!)}</span>
            </div>
          ) : null}
        </div>

        <div className="order-confirm-recipient">
          <span className="order-confirm-meta-label">Prejemnik</span>
          <span className="order-confirm-meta-value">{order.full_name}</span>
        </div>
      </aside>

      <div className="order-confirm-actions">
        <Link href="/kolekcija" className="order-confirm-primary">
          Nadaljuj z raziskovanjem
        </Link>
        {!paid ? (
          <Link href="/checkout" className="order-confirm-secondary">
            Nazaj na blagajno
          </Link>
        ) : null}
        {showAccountOrders ? (
          <Link href="/racun/narocila" className="order-confirm-secondary">
            Moja naročila
          </Link>
        ) : null}
      </div>
    </div>
  );
}
