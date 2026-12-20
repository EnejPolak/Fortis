import { AdminBrandManager } from "@/components/admin/AdminBrandManager";
import { listBrands, CatalogUnavailableError } from "@/lib/catalog/db";

export const dynamic = "force-dynamic";

export default async function AdminBrandsPage() {
  let brands;
  try {
    brands = await listBrands();
  } catch (err) {
    return (
      <p className="admin-banner admin-banner--error">
        {err instanceof CatalogUnavailableError
          ? err.message
          : "Znamke niso na voljo."}
      </p>
    );
  }
  return <AdminBrandManager initialBrands={brands} />;
}
