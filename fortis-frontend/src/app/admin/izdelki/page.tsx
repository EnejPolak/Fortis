import Link from "next/link";
import { AdminProductActiveToggle } from "@/components/admin/AdminProductActiveToggle";
import { listSellableProducts } from "@/lib/commerce/catalog";
import { formatEurFromCents } from "@/lib/commerce/money";
import { getServiceSupabase } from "@/lib/supabase/admin";

export default async function AdminProductsPage() {
  const products = listSellableProducts();
  const supabase = getServiceSupabase();

  const inventory = new Map<
    string,
    { stock_quantity: number; is_active: boolean; sku: string | null }
  >();

  if (supabase) {
    const ids = products.flatMap((p) => p.variants.map((v) => v.id));
    if (ids.length) {
      const { data } = await supabase
        .from("product_inventory")
        .select("variant_id, stock_quantity, is_active, sku")
        .in("variant_id", ids);
      for (const row of data ?? []) {
        inventory.set(row.variant_id, row);
      }
    }
  }

  const brands = [...new Set(products.map((p) => p.brand))].sort();

  return (
    <div>
      <h1 className="shop-title">Izdelki</h1>
      <p className="shop-lead">
        Katalog ostane v kodi ({products.length} prodajnih). Tukaj vidite stanje
        zaloge in aktivnost. Zalogo urejate v{" "}
        <Link href="/admin/zaloga">Zaloga</Link>.
      </p>

      <p className="admin-muted" style={{ marginBottom: "1rem" }}>
        Znamke: {brands.join(" · ")}
      </p>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Izdelek</th>
              <th>Cena</th>
              <th>Na voljo</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) =>
              product.variants.map((variant) => {
                const inv = inventory.get(variant.id);
                const exists = Boolean(inv);
                const available = inv?.stock_quantity ?? 0;
                const active = inv?.is_active ?? false;
                return (
                  <tr key={variant.id}>
                    <td data-label="Izdelek">
                      <strong>
                        {product.brand} — {product.name}
                      </strong>
                      <br />
                      <span className="admin-muted">
                        {variant.volumeLabel} · {variant.id}
                        {inv?.sku ? ` · SKU ${inv.sku}` : ""}
                      </span>
                    </td>
                    <td data-label="Cena">{formatEurFromCents(variant.unitCents)}</td>
                    <td data-label="Na voljo">{exists ? available : "ni vpisano"}</td>
                    <td data-label="Status">
                      {!exists
                        ? "Brez zaloge"
                        : active
                          ? available > 0
                            ? "Aktiven"
                            : "Aktiven · 0"
                          : "Neaktiven"}
                    </td>
                    <td data-label="Uredi">
                      {exists ? (
                        <AdminProductActiveToggle
                          variantId={variant.id}
                          slug={product.slug}
                          catalogueCents={variant.unitCents}
                          initialActive={active}
                          initialStock={available}
                        />
                      ) : (
                        <Link
                          href="/admin/zaloga"
                          className="shop-secondary"
                        >
                          Ustvari v zalogi
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
