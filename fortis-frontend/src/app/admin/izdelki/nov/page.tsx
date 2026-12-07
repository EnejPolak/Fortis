import { AdminProductEditor } from "@/components/admin/AdminProductEditor";
import { listBrands, CatalogUnavailableError } from "@/lib/catalog/db";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  try {
    const brands = await listBrands();
    if (!brands.length) {
      return (
        <div className="admin-empty admin-section">
          <p>Ni znamk. Najprej dodajte znamko.</p>
          <a href="/admin/znamke" className="admin-btn admin-btn--primary">
            Odpri znamke
          </a>
        </div>
      );
    }
    return <AdminProductEditor brands={brands} />;
  } catch (err) {
    return (
      <p className="admin-banner admin-banner--error">
        {err instanceof CatalogUnavailableError
          ? err.message
          : "Katalog ni na voljo."}
      </p>
    );
  }
}
