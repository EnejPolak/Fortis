import { createServerSupabase } from "@/lib/supabase/server";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { getVariantByIdFromDb } from "@/lib/catalog/db";
import {
  StockAlertsList,
  type AccountStockAlert,
} from "@/components/account/StockAlertsList";

export const dynamic = "force-dynamic";

export default async function AccountStockAlertsPage() {
  const userClient = await createServerSupabase();
  if (!userClient) {
    return <p className="shop-banner shop-banner--error">Račun ni na voljo.</p>;
  }

  const {
    data: { user },
  } = await userClient.auth.getUser();
  if (!user) return null;

  const supabase = getServiceSupabase();
  if (!supabase) {
    return <p className="shop-banner shop-banner--error">Storitev ni na voljo.</p>;
  }

  const email = user.email?.toLowerCase() ?? null;
  const statuses = ["pending_confirmation", "active", "notified"] as const;

  const [{ data: byUser }, { data: byEmail }] = await Promise.all([
    supabase
      .from("stock_alert_subscriptions")
      .select(
        "id, variant_id, product_slug, status, created_at, email, user_id"
      )
      .eq("user_id", user.id)
      .in("status", [...statuses])
      .order("created_at", { ascending: false })
      .limit(100),
    email
      ? supabase
          .from("stock_alert_subscriptions")
          .select(
            "id, variant_id, product_slug, status, created_at, email, user_id"
          )
          .eq("email", email)
          .in("status", [...statuses])
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  const merged = new Map<string, NonNullable<typeof byUser>[number]>();
  for (const row of [...(byUser ?? []), ...(byEmail ?? [])]) {
    const owns =
      row.user_id === user.id || (email != null && row.email === email);
    if (!owns) continue;
    merged.set(row.id, row);
  }

  const items: AccountStockAlert[] = [];
  for (const row of merged.values()) {
    const mapped = await getVariantByIdFromDb(row.variant_id);
    items.push({
      id: row.id,
      variantId: row.variant_id,
      productSlug: row.product_slug,
      productName: mapped?.product.name ?? row.product_slug,
      brand: mapped?.product.brandName ?? "",
      volumeLabel: mapped?.variant.volumeLabel ?? "",
      status: row.status,
      createdAt: row.created_at,
    });
  }

  items.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return <StockAlertsList items={items} />;
}
