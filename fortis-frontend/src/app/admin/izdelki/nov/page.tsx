import { AdminProductEditor } from "@/components/admin/AdminProductEditor";
import { listBrands, CatalogUnavailableError } from "@/lib/catalog/db";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  try {
    const brands = await listBrands();
    if (!brands.length) {
      return (
        <p className="shop-banner shop-banner--error">
          Ni znamk. Najprej uvozite katalog (`db:seed-catalog`) ali dodajte znamko.
        </p>
      );
    }
    return <AdminProductEditor brands={brands} />;
  } catch (err) {
    return (
      <p className="shop-banner shop-banner--error">
        {err instanceof CatalogUnavailableError
          ? err.message
          : "Katalog ni na voljo."}
      </p>
    );
  }
}
