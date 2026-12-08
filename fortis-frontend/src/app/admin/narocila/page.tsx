import Link from "next/link";
import { formatEurFromCents } from "@/lib/commerce/money";
import { applyAdminPaidOrdersFilter } from "@/lib/commerce/admin-orders";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

const PAYMENT: Record<string, string> = {
  pending: "V teku",
  processing: "V obdelavi",
  paid: "Plačano",
  failed: "Ni uspelo",
  cancelled: "Preklicano",
  refunded: "Povrnjeno",
  partially_refunded: "Delno povrnjeno",
};

const FULFILLMENT: Record<string, string> = {
  unfulfilled: "Neizpolnjeno",
  ready: "Pripravljeno",
  shipped: "Odposlano",
  delivered: "Zaključeno",
  cancelled: "Preklicano",
};

const PAGE_SIZE = 100;

function ordersHref(opts: { status?: string | null; q?: string }) {
  const params = new URLSearchParams();
  if (opts.status) params.set("status", opts.status);
  if (opts.q?.trim()) params.set("q", opts.q.trim());
  const qs = params.toString();
  return qs ? `/admin/narocila?${qs}` : "/admin/narocila";
}

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; payment?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const supabase = getServiceSupabase();
  if (!supabase) {
    return (
      <p className="admin-banner admin-banner--error">Supabase ni na voljo.</p>
    );
  }

  const fulfillmentStatus = sp.status?.trim() || null;
  const search = sp.q?.trim() || "";

  // Paid-only filter first — before search, fulfillment chips, order, limit.
  let query = applyAdminPaidOrdersFilter(
    supabase
      .from("orders")
      .select(
        "order_number, email, full_name, total_cents, payment_status, fulfillment_status, fulfillment, paid_at, created_at",
        { count: "exact" }
      ),
    { search }
  );

  if (fulfillmentStatus) {
    query = query.eq("fulfillment_status", fulfillmentStatus);
  }

  const { data: orders, count } = await query
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE);

  const total = count ?? (orders ?? []).length;

  const chip = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={active ? "admin-chip admin-chip--active" : "admin-chip"}
    >
      {label}
    </Link>
  );

  const emptyMessage = search
    ? "Ni plačanih naročil za to iskanje."
    : fulfillmentStatus
      ? "Ni plačanih naročil za ta filter."
      : "Plačanih naročil še ni.";

  return (
    <div className="admin-orders-page">
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Naročila</h1>
          <p className="admin-lead">
            {total === 0
              ? "Samo plačana naročila"
              : total > (orders?.length ?? 0)
                ? `${total} plačanih · prikazanih ${orders?.length ?? 0}`
                : `${total} plačanih`}
          </p>
        </div>
      </div>

      <div className="admin-orders-controls">
        <form
          className="admin-orders-search"
          method="get"
          action="/admin/narocila"
        >
          {fulfillmentStatus ? (
            <input type="hidden" name="status" value={fulfillmentStatus} />
          ) : null}
          <input
            className="admin-input admin-orders-search-input"
            type="search"
            name="q"
            defaultValue={search}
            placeholder="Išči številko, e-pošto ali ime…"
            aria-label="Iskanje plačanih naročil"
          />
          <button
            type="submit"
            className="admin-btn admin-btn--secondary admin-orders-search-btn"
          >
            Išči
          </button>
        </form>

        <div className="admin-filter-chips admin-orders-filters" role="navigation" aria-label="Filter izpolnitve">
          {chip(
            ordersHref({ q: search }),
            "Vsa plačana",
            !fulfillmentStatus
          )}
          {chip(
            ordersHref({ status: "unfulfilled", q: search }),
            "Za pripravo",
            fulfillmentStatus === "unfulfilled"
          )}
          {chip(
            ordersHref({ status: "ready", q: search }),
            "Za prevzem",
            fulfillmentStatus === "ready"
          )}
          {chip(
            ordersHref({ status: "shipped", q: search }),
            "Odposlana",
            fulfillmentStatus === "shipped"
          )}
        </div>
      </div>

      {!orders?.length ? (
        <div className="admin-empty admin-section admin-orders-empty">
          <p className="admin-orders-empty-title">{emptyMessage}</p>
          <p className="admin-muted" style={{ margin: 0 }}>
            {search || fulfillmentStatus
              ? "Poskusite drugačno iskanje ali počistite filter."
              : "Ko bo plačilo potrjeno, se naročilo prikaže tukaj."}
          </p>
          {search || fulfillmentStatus ? (
            <p style={{ margin: "1rem 0 0" }}>
              <Link href="/admin/narocila" className="admin-link">
                Počisti filtre
              </Link>
            </p>
          ) : null}
        </div>
      ) : (
        <div className="admin-section admin-orders-results">
          <div className="admin-desktop-only">
            <div className="admin-order-row admin-order-row--head" aria-hidden>
              <span>Naročilo</span>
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
                    <span className="admin-order-id">
                      <strong>{o.order_number}</strong>
                      <span className="admin-muted admin-num">
                        {new Date(o.created_at).toLocaleString("sl-SI", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </span>
                    <span className="admin-order-customer">
                      <span className="admin-order-customer-name">
                        {o.full_name}
                      </span>
                      <span className="admin-muted">{o.email}</span>
                    </span>
                    <span className="admin-num admin-order-total">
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

          <div className="admin-mobile-list admin-mobile-only admin-orders-mobile">
            {orders.map((o) => (
              <Link
                key={o.order_number}
                href={`/admin/narocila/${encodeURIComponent(o.order_number)}`}
                className="admin-mobile-card admin-order-card"
              >
                <div className="admin-mobile-card-body">
                  <div className="admin-order-card-top">
                    <span className="admin-product-name">{o.order_number}</span>
                    <span className="admin-num admin-order-total">
                      {formatEurFromCents(o.total_cents)}
                    </span>
                  </div>
                  <p className="admin-muted admin-order-card-date">
                    {new Date(o.created_at).toLocaleString("sl-SI", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  <p className="admin-order-card-customer">
                    {o.full_name}
                    <span className="admin-muted"> · {o.email}</span>
                  </p>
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
