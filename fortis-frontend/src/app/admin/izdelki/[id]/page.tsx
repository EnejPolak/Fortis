import { notFound } from "next/navigation";
import { AdminProductEditor } from "@/components/admin/AdminProductEditor";
import {
  getProductById,
  listBrands,
  CatalogUnavailableError,
} from "@/lib/catalog/db";

export const dynamic = "force-dynamic";

export default async function AdminEditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let product;
  let brands;
  try {
    [product, brands] = await Promise.all([
      getProductById(id),
      listBrands(),
    ]);
  } catch (err) {
    if (err instanceof CatalogUnavailableError) {
      return <p className="admin-banner admin-banner--error">{err.message}</p>;
    }
    throw err;
  }
  if (!product) notFound();
  return <AdminProductEditor brands={brands} product={product} />;
}
