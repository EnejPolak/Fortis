import Link from "next/link";
import Image from "next/image";
import { listProducts, listBrands, CatalogUnavailableError } from "@/lib/catalog/db";
import { formatEurFromCents } from "@/lib/commerce/money";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  draft: "Osnutek",
  published: "Objavljeno",
  archived: "Arhivirano",
};

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    brand?: string;
    status?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const limit = 40;
  const publication =
    sp.status === "draft" || sp.status === "published" || sp.status === "archived"
      ? sp.status
      : "all";

  let items: Awaited<ReturnType<typeof listProducts>>["items"] = [];
  let total = 0;
  let brands: Awaited<ReturnType<typeof listBrands>> = [];
  let error: string | null = null;

  try {
    brands = await listBrands();
    const result = await listProducts({
      publication,
      search: sp.q,
      brandSlug: sp.brand || undefined,
      limit,
      offset: (page - 1) * limit,
    });
    items = result.items;
    total = result.total;
  } catch (err) {
    error =
      err instanceof CatalogUnavailableError
        ? err.message
        : "Katalog ni na voljo. Zaženite migracijo 007 in db:seed-catalog.";
  }

  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <div className="admin-page-heading">
        <div>
          <h1 className="shop-title">Izdelki</h1>
          <p className="shop-lead">
            Katalog v bazi ({total}). Zalogo urejate v{" "}
            <Link href="/admin/zaloga">Zaloga</Link>.
          </p>
        </div>
        <Link href="/admin/izdelki/nov" className="shop-primary">
          Dodaj parfum
        </Link>
      </div>

      {error ? (
        <p className="shop-banner shop-banner--error">{error}</p>
      ) : null}

      <form className="admin-inventory-toolbar" method="get">
        <label className="admin-search-label">
          Iskanje
          <input
            className="shop-input"
            type="search"
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Ime, znamka, slug, SKU"
          />
        </label>
        <label className="admin-search-label">
          Znamka
          <select className="shop-input" name="brand" defaultValue={sp.brand ?? ""}>
            <option value="">Vse</option>
            {brands.map((b) => (
              <option key={b.id} value={b.slug}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-search-label">
          Status
          <select className="shop-input" name="status" defaultValue={sp.status ?? "all"}>
            <option value="all">Vse</option>
            <option value="published">Objavljeno</option>
            <option value="draft">Osnutek</option>
            <option value="archived">Arhivirano</option>
          </select>
        </label>
        <button type="submit" className="shop-secondary">
          Filtriraj
        </button>
      </form>

      {!error && items.length === 0 ? (
        <p className="shop-lead">Ni izdelkov za ta filter.</p>
      ) : null}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Izdelek</th>
              <th>Znamka</th>
              <th>Variante</th>
              <th>Cena</th>
              <th>Status</th>
              <th>Posodobljeno</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td data-label="Izdelek">
                  <div className="admin-product-cell">
                    <div className="admin-product-thumb">
                      {item.imageSrc ? (
                        <Image
                          src={item.imageSrc}
                          alt=""
                          fill
                          sizes="96px"
                          className="admin-product-thumb-img"
                        />
                      ) : null}
                    </div>
                    <div className="admin-product-text">
                      <strong>{item.name}</strong>
                      <br />
                      <span className="admin-muted">{item.slug}</span>
                    </div>
                  </div>
                </td>
                <td data-label="Znamka">{item.brand}</td>
                <td data-label="Variante">{item.variantCount}</td>
                <td data-label="Cena">
                  {item.priceCentsMin == null
                    ? "—"
                    : item.priceCentsMax != null &&
                        item.priceCentsMax !== item.priceCentsMin
                      ? `${formatEurFromCents(item.priceCentsMin)} – ${formatEurFromCents(item.priceCentsMax)}`
                      : formatEurFromCents(item.priceCentsMin)}
                </td>
                <td data-label="Status">
                  {STATUS_LABEL[item.publicationStatus] ?? item.publicationStatus}
                  {item.isFeatured ? " · Izbor" : ""}
                </td>
                <td data-label="Posodobljeno">
                  {new Date(item.updatedAt).toLocaleString("sl-SI")}
                </td>
                <td data-label="Uredi">
                  <Link
                    href={`/admin/izdelki/${item.id}`}
                    className="shop-secondary"
                  >
                    Uredi
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <div className="admin-actions" style={{ marginTop: "1rem" }}>
          {page > 1 ? (
            <Link
              className="shop-secondary"
              href={`/admin/izdelki?${new URLSearchParams({
                ...(sp.q ? { q: sp.q } : {}),
                ...(sp.brand ? { brand: sp.brand } : {}),
                ...(sp.status ? { status: sp.status } : {}),
                page: String(page - 1),
              }).toString()}`}
            >
              Nazaj
            </Link>
          ) : null}
          <span className="admin-muted">
            Stran {page} / {pages}
          </span>
          {page < pages ? (
            <Link
              className="shop-secondary"
              href={`/admin/izdelki?${new URLSearchParams({
                ...(sp.q ? { q: sp.q } : {}),
                ...(sp.brand ? { brand: sp.brand } : {}),
                ...(sp.status ? { status: sp.status } : {}),
                page: String(page + 1),
              }).toString()}`}
            >
              Naprej
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
