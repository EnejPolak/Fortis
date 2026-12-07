import { AdminBestsellersManager } from "@/components/admin/AdminBestsellersManager";
import {
  CatalogUnavailableError,
  listHomepageBestsellers,
  listProducts,
} from "@/lib/catalog/db";

export const dynamic = "force-dynamic";

export default async function AdminBestsellersPage() {
  try {
    const [selected, catalog] = await Promise.all([
      listHomepageBestsellers(4),
      listProducts({ publication: "published", limit: 200, offset: 0 }),
    ]);

    return (
      <AdminBestsellersManager
        initialSelected={selected.map((p) => ({
          id: p.id,
          name: p.name,
          brand: p.brandName,
          slug: p.slug,
        }))}
        available={catalog.items.map((p) => ({
          id: p.id,
          name: p.name,
          brand: p.brand,
          slug: p.slug,
        }))}
      />
    );
  } catch (err) {
    return (
      <p className="admin-banner admin-banner--error">
        {err instanceof CatalogUnavailableError
          ? err.message
          : "Seznama ni mogoče naložiti."}
      </p>
    );
  }
}
