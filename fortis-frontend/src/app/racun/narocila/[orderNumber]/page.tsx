import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountPageHeader } from "@/components/account/AccountPageHeader";
import { AccountThumb } from "@/components/account/AccountThumb";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatEurFromCents } from "@/lib/commerce/money";
import {
  customerOrderStatus,
  isCustomerAccountVisiblePaymentStatus,
} from "@/lib/commerce/customer-order-status";
import { hasVatSnapshot, vatIncludedLabel } from "@/lib/commerce/vat";

type Props = { params: Promise<{ orderNumber: string }> };

export default async function OrderDetailPage({ params }: Props) {
  const { orderNumber } = await params;
  const supabase = await createServerSupabase();
  if (!supabase) notFound();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const { data: order } = await supabase
    .from("orders")
    .select("*")
    .eq("order_number", decodeURIComponent(orderNumber))
    .eq("user_id", user.id)
    .maybeSingle();

  if (!order) notFound();

  // Account detail only for verified successful payments (incl. later refunds).
  // Unpaid / failed / cancelled checkouts stay out of /racun; checkout return is separate.
  if (!isCustomerAccountVisiblePaymentStatus(order.payment_status)) {
    notFound();
  }

  const { data: items, error: itemsError } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", order.id);

  const address = order.shipping_address as {
    line1?: string;
    line2?: string;
    city?: string;
    postalCode?: string;
    country?: string;
  } | null;

  const status = customerOrderStatus({
    paymentStatus: order.payment_status,
    fulfillmentStatus: order.fulfillment_status,
    fulfillment: order.fulfillment,
  });

  const isPaidPickupPreparing =
    order.payment_status === "paid" &&
    order.fulfillment === "pickup" &&
    order.fulfillment_status === "unfulfilled";

  const isReadyPickup =
    order.payment_status === "paid" &&
    order.fulfillment === "pickup" &&
    order.fulfillment_status === "ready";

  return (
    <div className="account-order-detail">
      <p className="account-back">
        <Link href="/racun/narocila" className="shop-secondary">
          Moja naročila
        </Link>
      </p>

      <AccountPageHeader
        title={order.order_number}
        description={new Date(order.created_at).toLocaleDateString("sl-SI", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      />

      <p className="account-order-detail-status">
        <span className={`account-status account-status--${status.tone}`}>
          {status.label}
        </span>
      </p>

      {isPaidPickupPreparing ? (
        <p className="account-guidance" role="status">
          Ko bo naročilo pripravljeno za prevzem, te obvestimo po e-pošti.
        </p>
      ) : null}
      {isReadyPickup ? (
        <p className="account-guidance" role="status">
          Naročilo je pripravljeno za prevzem v ateljeju.
        </p>
      ) : null}
      {order.payment_status === "pending" ? (
        <p className="account-guidance" role="status">
          Naročilo čaka na dokončano plačilo. Priprava se začne po uspešnem
          plačilu.
        </p>
      ) : null}

      <section className="account-section" aria-labelledby="order-items-heading">
        <h2 id="order-items-heading" className="account-section-title">
          Izdelki
        </h2>
        {itemsError ? (
          <p className="shop-banner shop-banner--error" role="alert">
            Postavk ni bilo mogoče naložiti.
          </p>
        ) : (
          <ul className="account-line-list">
            {(items ?? []).map((item) => (
              <li key={item.id} className="account-line-row">
                <AccountThumb
                  src={item.image_src}
                  alt={item.product_name}
                  size="md"
                />
                <div className="account-line-copy">
                  {item.brand ? (
                    <p className="account-line-brand">{item.brand}</p>
                  ) : null}
                  <p className="account-line-name">{item.product_name}</p>
                  <p className="account-line-meta">
                    {item.volume_label}
                    {" · "}
                    {item.quantity}× {formatEurFromCents(item.unit_cents)}
                  </p>
                </div>
                <p className="account-line-price">
                  {formatEurFromCents(item.line_cents)}
                </p>
              </li>
            ))}
          </ul>
        )}

        <div className="account-totals">
          <div className="account-total-row">
            <span>Znesek izdelkov</span>
            <span>{formatEurFromCents(order.subtotal_cents)}</span>
          </div>
          <div className="account-total-row">
            <span>
              {order.fulfillment === "pickup" ? "Osebni prevzem" : "Dostava"}
            </span>
            <span>{formatEurFromCents(order.shipping_cents)}</span>
          </div>
          <div className="account-total-row account-total-row--grand">
            <span>Skupaj</span>
            <span>{formatEurFromCents(order.total_cents)}</span>
          </div>
          {hasVatSnapshot(order) ? (
            <div className="account-total-row account-total-row--vat">
              <span>{vatIncludedLabel(order.vat_rate_bps)}</span>
              <span>{formatEurFromCents(order.vat_included_cents)}</span>
            </div>
          ) : null}
        </div>
      </section>

      <section className="account-section" aria-labelledby="order-fulfill-heading">
        <h2 id="order-fulfill-heading" className="account-section-title">
          {order.fulfillment === "pickup" ? "Osebni prevzem" : "Dostava"}
        </h2>
        <p className="account-body">
          {order.full_name}
          <br />
          {order.email}
          {order.phone ? (
            <>
              <br />
              {order.phone}
            </>
          ) : null}
        </p>
        {address ? (
          <p className="account-body">
            {address.line1}
            {address.line2 ? `, ${address.line2}` : ""}
            <br />
            {address.postalCode} {address.city}
            {address.country ? (
              <>
                <br />
                {address.country}
              </>
            ) : null}
          </p>
        ) : (
          <p className="account-body">Osebni prevzem v ateljeju.</p>
        )}
        {order.tracking_url ? (
          <p>
            <a
              href={order.tracking_url}
              className="shop-secondary"
              target="_blank"
              rel="noopener noreferrer"
            >
              Sledenje pošiljki
            </a>
          </p>
        ) : null}
      </section>

      <p className="account-support">
        Podpora:{" "}
        <Link href="/contact" className="shop-secondary">
          Kontakt
        </Link>
      </p>
    </div>
  );
}
