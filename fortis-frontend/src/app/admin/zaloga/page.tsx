import { listSellableProductsAsync } from "@/lib/commerce/catalog";
import { getServiceSupabase } from "@/lib/supabase/admin";
import {
  AdminInventoryTable,
  type AdminInventoryRow,
} from "@/components/admin/AdminInventoryTable";

export const dynamic = "force-dynamic";

export default async function AdminStockPage() {
  const products = await listSellableProductsAsync();
  const supabase = getServiceSupabase();

  const inventory = new Map<
    string,
    {
      stock_quantity: number;
      unit_cents: number | null;
      is_active: boolean;
      sku: string | null;
      shipping_weight_grams: number | null;
    }
  >();
  const reservedByVariant = new Map<string, number>();
  const waitingByVariant = new Map<string, number>();

  if (supabase) {
    const ids = products.flatMap((p) => p.variants.map((v) => v.id));
    if (ids.length) {
      const { data } = await supabase
        .from("product_inventory")
        .select(
          "variant_id, stock_quantity, unit_cents, is_active, sku, shipping_weight_grams"
        )
        .in("variant_id", ids);
      for (const row of data ?? []) {
        inventory.set(row.variant_id, row);
      }

      const { data: reservations } = await supabase
        .from("inventory_reservations")
        .select("variant_id, quantity")
        .eq("status", "active")
        .in("variant_id", ids);

      for (const row of reservations ?? []) {
        reservedByVariant.set(
          row.variant_id,
          (reservedByVariant.get(row.variant_id) ?? 0) + (row.quantity ?? 0)
        );
      }

      const { data: waiting } = await supabase
        .from("stock_alert_subscriptions")
        .select("variant_id")
        .eq("status", "active")
        .in("variant_id", ids);

      for (const row of waiting ?? []) {
        waitingByVariant.set(
          row.variant_id,
          (waitingByVariant.get(row.variant_id) ?? 0) + 1
        );
      }
    }
  }

  const rows: AdminInventoryRow[] = products.flatMap((product) =>
    product.variants.map((variant) => {
      const inv = inventory.get(variant.id);
      const available = inv?.stock_quantity ?? 0;
      const reserved = reservedByVariant.get(variant.id) ?? 0;
      return {
        variantId: variant.id,
        slug: product.slug,
        brand: product.brand,
        name: product.name,
        imageSrc: product.imageSrc,
        volumeLabel: variant.volumeLabel,
        catalogueCents: variant.unitCents,
        sku: inv?.sku ?? "",
        unitCentsOverride: inv?.unit_cents ?? null,
        shippingWeightGrams: inv?.shipping_weight_grams ?? null,
        isActive: inv?.is_active ?? true,
        available,
        reserved,
        physical: available + reserved,
        exists: Boolean(inv),
        waitingSubscribers: waitingByVariant.get(variant.id) ?? 0,
      };
    })
  );

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Zaloga</h1>
          <p className="admin-lead">
            Fizično = na voljo + rezervirano. Na voljo je zaloga brez aktivnih
            checkout rezervacij (začasni hold, ne prodaja). Plačilo potrdi
            rezervacijo; preklic/potek jo sprosti enkrat.
          </p>
        </div>
      </div>
      <AdminInventoryTable rows={rows} />
    </div>
  );
}
