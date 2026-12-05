import Link from "next/link";
import { formatEurFromCents } from "@/lib/commerce/money";
import { listSellableProductsAsync } from "@/lib/commerce/catalog";
import { getServiceSupabase } from "@/lib/supabase/admin";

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

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const supabase = getServiceSupabase();
  let catalogueCount = 0;
  try {
    catalogueCount = (await listSellableProductsAsync()).length;
  } catch {
    catalogueCount = 0;
  }

  let pending = 0;
  let paidUnfulfilled = 0;
  let readyPickup = 0;
  let paidTotalCents = 0;
  let paidOrders = 0;
  let zeroStock = 0;
  let inactive = 0;
  let inventoryRows = 0;
  let recent: Array<{
    order_number: string;
    full_name: string;
    total_cents: number;
    payment_status: string;
    fulfillment_status: string;
    created_at: string;
  }> = [];

  if (supabase) {
    const { count: p } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("payment_status", "pending");
    pending = p ?? 0;

    const { count: u } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("payment_status", "paid")
      .eq("fulfillment_status", "unfulfilled");
    paidUnfulfilled = u ?? 0;

    const { count: r } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("payment_status", "paid")
      .eq("fulfillment_status", "ready");
    readyPickup = r ?? 0;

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

    const { count: ina } = await supabase
      .from("product_inventory")
      .select("variant_id", { count: "exact", head: true })
      .eq("is_active", false);
    inactive = ina ?? 0;

    const { data: recentRows } = await supabase
      .from("orders")
      .select(
        "order_number, full_name, total_cents, payment_status, fulfillment_status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(8);
    recent = recentRows ?? [];
  }

  return (
    <div>
      <h1 className="shop-title">Pregled</h1>
      <p className="shop-lead">
        Dejanski podatki iz baze. Prazna naročila in zaloga 0 so veljavna stanja.
      </p>

      <ul className="admin-stats">
        <li>
          <span>Plačila v teku</span>
          <strong>{pending}</strong>
        </li>
        <li>
          <span>Plačano · neizpolnjeno</span>
          <strong>{paidUnfulfilled}</strong>
        </li>
        <li>
          <span>Pripravljeno za prevzem</span>
          <strong>{readyPickup}</strong>
        </li>
        <li>
          <span>Plačana naročila (vsota)</span>
          <strong>
            {paidOrders === 0 ? "0 €" : formatEurFromCents(paidTotalCents)}
          </strong>
          <span className="admin-muted">{paidOrders} naročil</span>
        </li>
        <li>
          <span>Katalog (prodajno)</span>
          <strong>{catalogueCount}</strong>
        </li>
        <li>
          <span>Vrstice zaloge</span>
          <strong>{inventoryRows}</strong>
        </li>
        <li>
          <span>Aktivno · zaloga 0</span>
          <strong>{zeroStock}</strong>
        </li>
        <li>
          <span>Neaktivni variant</span>
          <strong>{inactive}</strong>
        </li>
      </ul>

      <div className="admin-actions">
        <Link href="/admin/narocila?payment=paid&status=unfulfilled" className="shop-primary">
          Za pripravo
        </Link>
        <Link href="/admin/zaloga" className="shop-secondary">
          Zaloga
        </Link>
        <Link href="/admin/izdelki" className="shop-secondary">
          Izdelki
        </Link>
      </div>

      <section className="shop-section" style={{ marginTop: "2rem" }}>
        <h2 className="shop-section-title">Zadnja naročila</h2>
        {!recent.length ? (
          <p className="shop-lead">Ni naročil.</p>
        ) : (
          <ul className="order-list">
            {recent.map((o) => (
              <li key={o.order_number}>
                <Link
                  href={`/admin/narocila/${encodeURIComponent(o.order_number)}`}
                  className="order-list-item"
                >
                  <span className="order-list-id">{o.order_number}</span>
                  <span className="order-list-meta">
                    {o.full_name} ·{" "}
                    {new Date(o.created_at).toLocaleDateString("sl-SI")}
                  </span>
                  <span className="order-list-meta">
                    {PAYMENT[o.payment_status] ?? o.payment_status} ·{" "}
                    {FULFILLMENT[o.fulfillment_status] ?? o.fulfillment_status} ·{" "}
                    {formatEurFromCents(o.total_cents)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="admin-outstanding" role="note">
        Pred pravimi prodajami: dokončaj preverjanje Stripe Checkout + podpisanih
        webhookov (trenutno odloženo). Plačilni status je v adminu samo za branje.
      </p>
    </div>
  );
}
