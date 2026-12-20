import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminFulfillmentForm } from "@/components/admin/AdminFulfillmentForm";
import { AdminInvoicePanel } from "@/components/admin/AdminInvoicePanel";
import { AdminShippingAddress } from "@/components/admin/AdminShippingAddress";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { isAdminManagedOrder } from "@/lib/commerce/admin-orders";
import { loadOrderInvoiceAdminState } from "@/lib/commerce/invoice-admin";
import { formatEurFromCents } from "@/lib/commerce/money";
import { hasVatSnapshot, vatIncludedLabel } from "@/lib/commerce/vat";
import { getServiceSupabase } from "@/lib/supabase/admin";

const PAYMENT: Record<string, string> = {
  pending: "V teku",
  paid: "Plačano",
  failed: "Ni uspelo",
  cancelled: "Preklicano",
};

const FULFILLMENT: Record<string, string> = {
  unfulfilled: "Neizpolnjeno",
  ready: "Pripravljeno za prevzem",
  shipped: "Odposlano",
  delivered: "Zaključeno",
  cancelled: "Preklicano",
};

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const { orderNumber } = await params;
  const supabase = getServiceSupabase();
  if (!supabase) notFound();

  const { data: order } = await supabase
    .from("orders")
    .select("*")
    .eq("order_number", decodeURIComponent(orderNumber))
    .maybeSingle();

  if (!order) notFound();

  const { data: items } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", order.id);

  const collectedPayment = isAdminManagedOrder({
    paymentStatus: order.payment_status,
    paidAt: order.paid_at,
  });

  const invoiceState = collectedPayment
    ? await loadOrderInvoiceAdminState(
        supabase,
        order.id,
        order.current_invoice_version_id ?? null
      )
    : null;

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <p className="admin-muted" style={{ margin: "0 0 0.35rem" }}>
            <Link href="/admin/narocila" className="admin-link">
              Naročila
            </Link>
            {" / "}
            <span>{order.order_number}</span>
          </p>
          <h1 className="admin-title">{order.order_number}</h1>
          <p className="admin-lead">
            {new Date(order.created_at).toLocaleString("sl-SI", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
        <div className="admin-page-actions">
          <AdminStatusBadge tone={order.payment_status}>
            {PAYMENT[order.payment_status] ?? order.payment_status}
          </AdminStatusBadge>
          <AdminStatusBadge tone={order.fulfillment_status}>
            {FULFILLMENT[order.fulfillment_status] ?? order.fulfillment_status}
          </AdminStatusBadge>
        </div>
      </div>

      <div className="admin-order-detail">
        <section className="admin-section admin-order-detail-summary">
          <h2 className="admin-section-title">Artikli</h2>
          <div className="admin-order-summary-layout">
            <ul className="admin-order-items">
              {(items ?? []).map((item) => (
                <li key={item.id} className="admin-order-item">
                  <span>
                    {item.brand} — {item.product_name}
                    <br />
                    <span className="admin-muted">
                      {item.volume_label} × {item.quantity}
                    </span>
                  </span>
                  <strong className="admin-num">
                    {formatEurFromCents(item.line_cents)}
                  </strong>
                </li>
              ))}
            </ul>
            <div className="admin-order-totals">
              <div className="admin-order-totals-row">
                <span className="admin-muted">Znesek izdelkov</span>
                <span className="admin-num">
                  {formatEurFromCents(order.subtotal_cents)}
                </span>
              </div>
              <div className="admin-order-totals-row">
                <span className="admin-muted">
                  {order.fulfillment === "pickup" ? "Osebni prevzem" : "Dostava"}
                </span>
                <span className="admin-num">
                  {formatEurFromCents(order.shipping_cents)}
                </span>
              </div>
              <div className="admin-order-totals-row">
                <span className="admin-muted">Skupaj</span>
                <strong className="admin-num">
                  {formatEurFromCents(order.total_cents)}
                </strong>
              </div>
              {hasVatSnapshot(order) ? (
                <div className="admin-order-totals-row">
                  <span className="admin-muted">
                    {vatIncludedLabel(order.vat_rate_bps)}
                  </span>
                  <span className="admin-num">
                    {formatEurFromCents(order.vat_included_cents)}
                  </span>
                </div>
              ) : null}
              {order.shipping_weight_grams != null ? (
                <p className="admin-muted admin-order-totals-weight">
                  Teža paketa (posnetek): {order.shipping_weight_grams} g
                </p>
              ) : null}
            </div>
          </div>
        </section>

        <div
          className={
            order.fulfillment === "delivery"
              ? "admin-order-detail-pair"
              : "admin-order-detail-pair admin-order-detail-pair--single"
          }
        >
          <section className="admin-section">
            <h2 className="admin-section-title">Stranka</h2>
            <dl className="admin-dl">
              <div>
                <dt>Ime</dt>
                <dd>{order.full_name}</dd>
              </div>
              <div>
                <dt>E-pošta</dt>
                <dd>{order.email}</dd>
              </div>
              {order.phone ? (
                <div>
                  <dt>Telefon</dt>
                  <dd>{order.phone}</dd>
                </div>
              ) : null}
              <div>
                <dt>Način</dt>
                <dd>
                  {order.fulfillment === "pickup"
                    ? "Osebni prevzem"
                    : order.shipping_service_label || "Dostava na naslov"}
                </dd>
              </div>
              <div>
                <dt>Plačilo</dt>
                <dd>
                  <AdminStatusBadge tone={order.payment_status}>
                    {PAYMENT[order.payment_status] ?? order.payment_status}
                  </AdminStatusBadge>
                  <span className="admin-muted"> · samo branje</span>
                </dd>
              </div>
            </dl>
          </section>

          <AdminShippingAddress
            fulfillment={order.fulfillment}
            shippingAddress={order.shipping_address}
            fallbackFullName={order.full_name}
            fallbackPhone={order.phone}
          />
        </div>

        <div
          className={
            collectedPayment && invoiceState
              ? "admin-order-detail-pair"
              : "admin-order-detail-pair admin-order-detail-pair--single"
          }
        >
          <section className="admin-section">
            <h2 className="admin-section-title">Izpolnitev</h2>
            {order.payment_status === "paid" ? (
              <AdminFulfillmentForm
                orderNumber={order.order_number}
                currentStatus={order.fulfillment_status}
                fulfillment={order.fulfillment}
                trackingUrl={order.tracking_url ?? ""}
              />
            ) : (
              <p className="admin-helper">
                Status izpolnitve lahko spremenite šele po potrjenem plačilu.
              </p>
            )}
          </section>

          {collectedPayment && invoiceState ? (
            <section className="admin-section">
              <h2 className="admin-section-title">Račun</h2>
              <AdminInvoicePanel
                orderNumber={order.order_number}
                current={invoiceState.current}
                history={invoiceState.history}
                lastSend={invoiceState.lastSend}
              />
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
