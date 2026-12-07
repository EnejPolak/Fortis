import { AccountPageHeader } from "@/components/account/AccountPageHeader";
import { createServerSupabase } from "@/lib/supabase/server";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { getVariantByIdFromDb } from "@/lib/catalog/db";
import {
  StockAlertsList,
  type AccountStockAlert,
} from "@/components/account/StockAlertsList";

export const dynamic = "force-dynamic";

type AlertRow = {
  id: string;
  variant_id: string;
  product_slug: string;
  status: string;
  created_at: string;
  email: string;
  user_id: string | null;
};

export default async function AccountStockAlertsPage() {
  const userClient = await createServerSupabase();
  if (!userClient) {
    return (
      <p className="shop-banner shop-banner--error" role="alert">
        Račun ni na voljo.
      </p>
    );
  }

  const {
    data: { user },
  } = await userClient.auth.getUser();
  if (!user) return null;

  const header = (
    <AccountPageHeader
      title="Obvestila o zalogi"
      description="Obvestimo te, ko bo izbrani parfum spet na zalogi."
    />
  );

  const supabase = getServiceSupabase();
  if (!supabase) {
    return (
      <>
        {header}
        <StockAlertsList items={[]} loadError />
      </>
    );
  }

  const email = user.email?.toLowerCase() ?? null;
  const statuses = ["pending_confirmation", "active", "notified"] as const;

  const [userRes, emailRes] = await Promise.all([
    supabase
      .from("stock_alert_subscriptions")
      .select("id, variant_id, product_slug, status, created_at, email, user_id")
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
      : Promise.resolve({ data: [] as AlertRow[], error: null }),
  ]);

  if (userRes.error || emailRes.error) {
    return (
      <>
        {header}
        <StockAlertsList items={[]} loadError />
      </>
    );
  }

  const merged = new Map<string, AlertRow>();
  for (const row of [
    ...((userRes.data ?? []) as AlertRow[]),
    ...((emailRes.data ?? []) as AlertRow[]),
  ]) {
    const owns =
      row.user_id === user.id || (email != null && row.email === email);
    if (!owns) continue;
    merged.set(row.id, row);
  }

  const items: AccountStockAlert[] = [];
  for (const row of merged.values()) {
    let mapped: Awaited<ReturnType<typeof getVariantByIdFromDb>> = null;
    try {
      mapped = await getVariantByIdFromDb(row.variant_id);
    } catch {
      mapped = null;
    }
    items.push({
      id: row.id,
      variantId: row.variant_id,
      productSlug: row.product_slug,
      productName: mapped?.product.name ?? row.product_slug,
      brand: mapped?.product.brandName ?? "",
      volumeLabel: mapped?.variant.volumeLabel ?? "",
      status: row.status,
      createdAt: row.created_at,
      imageSrc: mapped?.product.imageSrc ?? null,
    });
  }

  items.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return (
    <>
      {header}
      <StockAlertsList items={items} />
    </>
  );
}
