import Link from "next/link";
import { formatEurFromCents } from "@/lib/commerce/money";
import { applyAdminPaidOrdersFilter } from "@/lib/commerce/admin-orders";
import { listSellableProductsAsync } from "@/lib/commerce/catalog";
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

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const supabase = getServiceSupabase();
  let catalogueCount = 0;
  try {
    catalogueCount = (await listSellableProductsAsync()).length;
  } catch {
    catalogueCount = 0;
  }

  let paidUnfulfilled = 0;
  let readyPickup = 0;
  let paidTotalCents = 0;
  let paidOrders = 0;
  let zeroStock = 0;
  let lowOrZero = 0;
  let inventoryRows = 0;
  let recent: Array<{
    order_number: string;
    full_name: string;
    total_cents: number;
    payment_status: string;
    fulfillment_status: string;
    created_at: string;
  }> = [];
  let stockAlerts: Array<{
    variant_id: string;
    slug: string;
    stock_quantity: number;
  }> = [];

  if (supabase) {
    const { count: u } = await applyAdminPaidOrdersFilter(
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("fulfillment_status", "unfulfilled")
    );
    paidUnfulfilled = u ?? 0;

    const { count: r } = await applyAdminPaidOrdersFilter(
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("fulfillment_status", "ready")
    );
    readyPickup = r ?? 0;

    // Revenue KPI: currently paid only (not refunded).
    const { data: paid } = await supabase
      .from("orders")
      .select("total_cents")
      .eq("payment_status", "paid");
    paidOrders = paid?.length ?? 0;
    paidTotalCents = (paid ?? []).reduce((s, o) => s + (o.total_cents ?? 0), 0);

    const { count: inv } = await supabase
      .from("product_inventory")
      .select("variant_id", { count: "exact", head: true });
    inventoryRows = inv ?? 0;

    const { count: z } = await supabase
      .from("product_inventory")
      .select("variant_id", { count: "exact", head: true })
      .eq("stock_quantity", 0)
      .eq("is_active", true);
    zeroStock = z ?? 0;

    const { count: lowCount } = await supabase
      .from("product_inventory")
      .select("variant_id", { count: "exact", head: true })
      .eq("is_active", true)
      .lte("stock_quantity", 2);
    lowOrZero = lowCount ?? 0;

    const { data: lowRows } = await supabase
      .from("product_inventory")
      .select("variant_id, slug, stock_quantity")
      .eq("is_active", true)
      .lte("stock_quantity", 2)
      .order("stock_quantity", { ascending: true })
      .limit(8);
    stockAlerts = lowRows ?? [];

    const { data: recentRows } = await applyAdminPaidOrdersFilter(
      supabase
        .from("orders")
        .select(
          "order_number, full_name, total_cents, payment_status, fulfillment_status, created_at"
        )
    )
      .order("created_at", { ascending: false })
      .limit(8);
    recent = recentRows ?? [];
  }

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Pregled</h1>
          <p className="admin-lead">Operativni povzetek naročil in zaloge.</p>
        </div>
        <div className="admin-page-actions">
          <Link
            href="/admin/narocila?status=unfulfilled"
            className="admin-btn admin-btn--primary"
          >
            Za pripravo
          </Link>
          <Link href="/admin/zaloga" className="admin-btn admin-btn--secondary">
            Zaloga
          </Link>
        </div>
      </div>

      <div className="admin-kpi-grid">
        <div className="admin-kpi">
          <span className="admin-kpi-label">Prihodek (plačano)</span>
          <span className="admin-kpi-value">
            {paidOrders === 0 ? "0 €" : formatEurFromCents(paidTotalCents)}
          </span>
          <span className="admin-kpi-hint">
            {paidOrders} plačanih naročil
          </span>
        </div>
        <Link
          href="/admin/narocila?status=unfulfilled"
          className="admin-kpi"
        >
          <span className="admin-kpi-label">Čaka na pripravo</span>
          <span className="admin-kpi-value">{paidUnfulfilled}</span>
          <span className="admin-kpi-hint">Plačano · neizpolnjeno</span>
        </Link>
        <Link href="/admin/narocila?status=ready" className="admin-kpi">
          <span className="admin-kpi-label">Pripravljeno za prevzem</span>
          <span className="admin-kpi-value">{readyPickup}</span>
          <span className="admin-kpi-hint">Odpri naročila</span>
        </Link>
        <Link href="/admin/zaloga" className="admin-kpi">
          <span className="admin-kpi-label">Nizka / prazna zaloga</span>
          <span className="admin-kpi-value">{lowOrZero}</span>
          <span className="admin-kpi-hint">Aktivne variante ≤ 2</span>
        </Link>
      </div>

      <ul className="admin-meta-row">
        <li>
          Prodajni katalog: <strong className="admin-num">{catalogueCount}</strong>
        </li>
        <li>
          Vrstice zaloge: <strong className="admin-num">{inventoryRows}</strong>
        </li>
        <li>
          Aktivno · 0: <strong className="admin-num">{zeroStock}</strong>
        </li>
      </ul>

      <div className="admin-overview-grid">
        <section className="admin-section">
          <div className="admin-section-head">
            <h2 className="admin-section-title">Zadnja plačana naročila</h2>
            <Link href="/admin/narocila" className="admin-link">
              Vsa naročila
            </Link>
          </div>
          {!recent.length ? (
            <div className="admin-empty">
              <p>Plačanih naročil še ni.</p>
              <Link href="/admin/narocila" className="admin-btn admin-btn--secondary">
                Odpri naročila
              </Link>
            </div>
          ) : (
            <ul className="admin-order-list">
              {recent.map((o) => (
                <li key={o.order_number}>
                  <Link
                    href={`/admin/narocila/${encodeURIComponent(o.order_number)}`}
                    className="admin-order-row"
                    style={{
                      gridTemplateColumns:
                        "minmax(0, 1.1fr) minmax(0, 1fr) auto auto",
                    }}
                  >
                    <span>
                      <strong>{o.order_number}</strong>
                      <br />
                      <span className="admin-muted">
                        {new Date(o.created_at).toLocaleDateString("sl-SI")}
                      </span>
                    </span>
                    <span>{o.full_name}</span>
                    <span className="admin-num">
                      {formatEurFromCents(o.total_cents)}
                    </span>
                    <span
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.25rem",
                        alignItems: "flex-end",
                      }}
                    >
                      <AdminStatusBadge tone={o.payment_status}>
                        {PAYMENT[o.payment_status] ?? o.payment_status}
                      </AdminStatusBadge>
                      <AdminStatusBadge tone={o.fulfillment_status}>
                        {FULFILLMENT[o.fulfillment_status] ??
                          o.fulfillment_status}
                      </AdminStatusBadge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="admin-section">
          <div className="admin-section-head">
            <h2 className="admin-section-title">Opozorila zaloge</h2>
            <Link href="/admin/zaloga" className="admin-link">
              Odpri zalogo
            </Link>
          </div>
          {!stockAlerts.length ? (
            <div className="admin-empty">
              <p>Ni aktivnih variant z nizko zalogo.</p>
            </div>
          ) : (
            <ul className="admin-order-list">
              {stockAlerts.map((row) => (
                <li key={row.variant_id}>
                  <div
                    className="admin-order-row"
                    style={{
                      gridTemplateColumns: "1fr auto",
                      cursor: "default",
                    }}
                  >
                    <span>
                      <span className="admin-product-name">{row.slug}</span>
                      <br />
                      <span className="admin-muted">{row.variant_id}</span>
                    </span>
                    <span
                      className={`admin-num ${
                        row.stock_quantity <= 0
                          ? "admin-stock-out"
                          : "admin-stock-warn"
                      }`}
                    >
                      {row.stock_quantity}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
