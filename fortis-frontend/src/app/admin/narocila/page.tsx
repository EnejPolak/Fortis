import Link from "next/link";
import { formatEurFromCents } from "@/lib/commerce/money";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

const PAYMENT: Record<string, string> = {
  pending: "V teku",
  paid: "Plačano",
  failed: "Ni uspelo",
  cancelled: "Preklicano",
};

const FULFILLMENT: Record<string, string> = {
  unfulfilled: "Neizpolnjeno",
  ready: "Pripravljeno",
  shipped: "Odposlano",
  delivered: "Zaključeno",
  cancelled: "Preklicano",
};

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; payment?: string }>;
}) {
  const sp = await searchParams;
  const supabase = getServiceSupabase();
  if (!supabase) {
    return (
      <p className="admin-banner admin-banner--error">Supabase ni na voljo.</p>
    );
  }

  let query = supabase
    .from("orders")
    .select(
      "order_number, email, full_name, total_cents, payment_status, fulfillment_status, fulfillment, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (sp.payment) query = query.eq("payment_status", sp.payment);
  if (sp.status) query = query.eq("fulfillment_status", sp.status);

  const { data: orders } = await query;

  const chip = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={active ? "admin-chip admin-chip--active" : "admin-chip"}
    >
      {label}
    </Link>
  );

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Naročila</h1>
          <p className="admin-lead">
            {(orders ?? []).length} prikazanih (zadnjih 100).
          </p>
        </div>
      </div>

      <div className="admin-filter-chips">
        {chip("/admin/narocila", "Vsa", !sp.payment && !sp.status)}
        {chip(
          "/admin/narocila?payment=paid",
          "Plačana",
          sp.payment === "paid" && !sp.status
        )}
        {chip(
          "/admin/narocila?status=unfulfilled&payment=paid",
          "Za pripravo",
          sp.payment === "paid" && sp.status === "unfulfilled"
        )}
        {chip(
          "/admin/narocila?status=ready",
          "Za prevzem",
          sp.status === "ready"
        )}
      </div>

      {!orders?.length ? (
        <div className="admin-empty admin-section">
          <p>Ni naročil za ta filter.</p>
        </div>
      ) : (
        <div className="admin-section" style={{ padding: 0, overflow: "hidden" }}>
          <div className="admin-desktop-only">
            <div
              className="admin-order-row"
              style={{
                color: "var(--admin-muted)",
                fontSize: "0.75rem",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                background: "rgba(0,0,0,0.18)",
                cursor: "default",
              }}
            >
              <span>Številka</span>
              <span>Datum</span>
              <span>Stranka</span>
              <span>Skupaj</span>
              <span>Plačilo</span>
              <span>Izpolnitev</span>
              <span></span>
            </div>
            <ul className="admin-order-list">
              {orders.map((o) => (
                <li key={o.order_number}>
                  <Link
                    href={`/admin/narocila/${encodeURIComponent(o.order_number)}`}
                    className="admin-order-row"
                  >
                    <strong>{o.order_number}</strong>
                    <span className="admin-num">
                      {new Date(o.created_at).toLocaleDateString("sl-SI")}
                    </span>
                    <span>
                      {o.full_name}
                      <br />
                      <span className="admin-muted">{o.email}</span>
                    </span>
                    <span className="admin-num">
                      {formatEurFromCents(o.total_cents)}
                    </span>
                    <AdminStatusBadge tone={o.payment_status}>
                      {PAYMENT[o.payment_status] ?? o.payment_status}
                    </AdminStatusBadge>
                    <AdminStatusBadge tone={o.fulfillment_status}>
                      {FULFILLMENT[o.fulfillment_status] ??
                        o.fulfillment_status}
                    </AdminStatusBadge>
                    <span className="admin-link">Odpri</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="admin-mobile-list admin-mobile-only" style={{ padding: "0.75rem" }}>
            {orders.map((o) => (
              <Link
                key={o.order_number}
                href={`/admin/narocila/${encodeURIComponent(o.order_number)}`}
                className="admin-mobile-card"
              >
                <div className="admin-mobile-card-body">
                  <span className="admin-product-name">{o.order_number}</span>
                  <div className="admin-mobile-card-meta">
                    <span>{o.full_name}</span>
                    <span className="admin-num">
                      {formatEurFromCents(o.total_cents)}
                    </span>
                  </div>
                  <div className="admin-mobile-card-meta">
                    <AdminStatusBadge tone={o.payment_status}>
                      {PAYMENT[o.payment_status] ?? o.payment_status}
                    </AdminStatusBadge>
                    <AdminStatusBadge tone={o.fulfillment_status}>
                      {FULFILLMENT[o.fulfillment_status] ??
                        o.fulfillment_status}
                    </AdminStatusBadge>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
