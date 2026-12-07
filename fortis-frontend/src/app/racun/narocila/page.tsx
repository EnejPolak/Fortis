import Link from "next/link";
import { AccountPageHeader } from "@/components/account/AccountPageHeader";
import { AccountThumb } from "@/components/account/AccountThumb";
import { createServerSupabase } from "@/lib/supabase/server";
import { formatEurFromCents } from "@/lib/commerce/money";
import {
  CUSTOMER_ACCOUNT_PAYMENT_STATUSES,
  customerOrderStatus,
} from "@/lib/commerce/customer-order-status";

const PAGE_SIZE = 20;
const MAX_THUMBS = 3;

type OrderItemRow = {
  product_name: string;
  brand: string | null;
  image_src: string | null;
  quantity: number;
  volume_label: string | null;
};

type Props = {
  searchParams: Promise<{ page?: string }>;
};

export default async function OrdersPage({ searchParams }: Props) {
  const params = await searchParams;
  const pageRaw = Number(params.page ?? "1");
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1;

  const supabase = await createServerSupabase();
  if (!supabase) {
    return (
      <p className="shop-banner shop-banner--error" role="alert">
        Račun ni na voljo.
      </p>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const { data: orders, error, count } = await supabase
    .from("orders")
    .select(
      "order_number, created_at, total_cents, payment_status, fulfillment_status, fulfillment, order_items(product_name, brand, image_src, quantity, volume_label)",
      { count: "exact" }
    )
    .eq("user_id", user.id)
    .in("payment_status", [...CUSTOMER_ACCOUNT_PAYMENT_STATUSES])
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return (
      <>
        <AccountPageHeader
          title="Moja naročila"
          description="Pregled tvojih naročil in stanja prevzema."
        />
        <p className="shop-banner shop-banner--error" role="alert">
          Naročil trenutno ni mogoče naložiti. Poskusi znova kasneje.
        </p>
      </>
    );
  }

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (!orders?.length) {
    return (
      <>
        <AccountPageHeader
          title="Moja naročila"
          description="Tukaj bodo prikazana tvoja plačana naročila."
        />
        <Link href="/kolekcija" className="shop-primary account-empty-cta">
          Razišči kolekcijo
        </Link>
      </>
    );
  }

  return (
    <>
      <AccountPageHeader
        title="Moja naročila"
        description="Pregled tvojih naročil in stanja prevzema."
      />

      <ul className="account-order-list">
        {orders.map((order) => {
          const items = (order.order_items ?? []) as OrderItemRow[];
          const itemCount = items.reduce(
            (sum, item) => sum + (item.quantity || 0),
            0
          );
          const status = customerOrderStatus({
            paymentStatus: order.payment_status,
            fulfillmentStatus: order.fulfillment_status,
            fulfillment: order.fulfillment,
          });
          const thumbs = items.slice(0, MAX_THUMBS);
          const extra = Math.max(0, items.length - thumbs.length);
          const summary =
            items.length === 0
              ? "Brez postavk"
              : items.length === 1
                ? `${items[0].brand ? `${items[0].brand} — ` : ""}${items[0].product_name}`
                : items
                    .slice(0, 2)
                    .map((i) => i.product_name)
                    .join(", ") + (items.length > 2 ? "…" : "");

          return (
            <li key={order.order_number} className="account-order-card">
              <div className="account-order-card-top">
                <div>
                  <p className="account-order-number">{order.order_number}</p>
                  <p className="account-order-date">
                    {new Date(order.created_at).toLocaleDateString("sl-SI", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </p>
                </div>
                <span
                  className={`account-status account-status--${status.tone}`}
                >
                  {status.label}
                </span>
              </div>

              <div className="account-order-card-body">
                <div
                  className="account-order-thumbs"
                  aria-hidden={items.length === 0}
                >
                  {thumbs.map((item, index) => (
                    <AccountThumb
                      key={`${order.order_number}-${index}`}
                      src={item.image_src}
                      alt=""
                      size={items.length > 1 ? "sm" : "md"}
                    />
                  ))}
                  {extra > 0 ? (
                    <span className="account-order-thumb-more">+{extra}</span>
                  ) : null}
                </div>
                <div className="account-order-summary">
                  {items.length === 1 && items[0].brand ? (
                    <p className="account-line-brand">{items[0].brand}</p>
                  ) : null}
                  <p className="account-order-products">
                    {items.length === 1 ? items[0].product_name : summary}
                  </p>
                  <p className="account-order-meta">
                    {items.length === 1 && items[0].volume_label
                      ? `${items[0].volume_label} · `
                      : null}
                    {itemCount}{" "}
                    {itemCount === 1
                      ? "izdelek"
                      : itemCount === 2
                        ? "izdelka"
                        : itemCount < 5
                          ? "izdelki"
                          : "izdelkov"}
                  </p>
                </div>
                <p className="account-order-total">
                  {formatEurFromCents(order.total_cents)}
                </p>
              </div>

              <div className="account-order-card-actions">
                <Link
                  href={`/racun/narocila/${encodeURIComponent(order.order_number)}`}
                  className="shop-secondary"
                >
                  Poglej naročilo
                </Link>
              </div>
            </li>
          );
        })}
      </ul>

      {totalPages > 1 ? (
        <nav className="account-pagination" aria-label="Strani naročil">
          {page > 1 ? (
            <Link
              href={`/racun/narocila?page=${page - 1}`}
              className="shop-secondary"
            >
              Prejšnja
            </Link>
          ) : (
            <span className="account-pagination-disabled">Prejšnja</span>
          )}
          <span className="account-pagination-status">
            Stran {page} / {totalPages}
          </span>
          {page < totalPages ? (
            <Link
              href={`/racun/narocila?page=${page + 1}`}
              className="shop-secondary"
            >
              Naslednja
            </Link>
          ) : (
            <span className="account-pagination-disabled">Naslednja</span>
          )}
        </nav>
      ) : null}
    </>
  );
}
