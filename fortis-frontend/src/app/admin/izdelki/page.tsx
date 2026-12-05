import Link from "next/link";
import Image from "next/image";
import { Search } from "lucide-react";
import { listProducts, listBrands, CatalogUnavailableError } from "@/lib/catalog/db";
import { formatEurFromCents } from "@/lib/commerce/money";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  draft: "Osnutek",
  published: "Objavljeno",
  archived: "Arhivirano",
};

function formatUpdated(iso: string) {
  return new Date(iso).toLocaleString("sl-SI", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
        : "Katalog trenutno ni na voljo.";
  }

  const pages = Math.max(1, Math.ceil(total / limit));
  const filtersActive = Boolean(sp.q || sp.brand || (sp.status && sp.status !== "all"));

  const qs = (extra: Record<string, string>) => {
    const params = new URLSearchParams({
      ...(sp.q ? { q: sp.q } : {}),
      ...(sp.brand ? { brand: sp.brand } : {}),
      ...(sp.status ? { status: sp.status } : {}),
      ...extra,
    });
    return params.toString();
  };

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Izdelki</h1>
          <p className="admin-lead">
            {total} {total === 1 ? "parfum" : "parfumov"} v katalogu.
          </p>
        </div>
        <div className="admin-page-actions">
          <Link href="/admin/izdelki/nov" className="admin-btn admin-btn--primary">
            Dodaj parfum
          </Link>
        </div>
      </div>

      {error ? (
        <p className="admin-banner admin-banner--error">{error}</p>
      ) : null}

      <form className="admin-toolbar" method="get">
        <div className="admin-search">
          <Search aria-hidden />
          <input
            className="admin-input"
            type="search"
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Ime, znamka, slug, SKU"
            aria-label="Iskanje"
          />
        </div>
        <label className="admin-toolbar-field">
          <span className="admin-label">Znamka</span>
          <select
            className="admin-select"
            name="brand"
            defaultValue={sp.brand ?? ""}
          >
            <option value="">Vse</option>
            {brands.map((b) => (
              <option key={b.id} value={b.slug}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-toolbar-field">
          <span className="admin-label">Objava</span>
          <select
            className="admin-select"
            name="status"
            defaultValue={sp.status ?? "all"}
          >
            <option value="all">Vse</option>
            <option value="published">Objavljeno</option>
            <option value="draft">Osnutek</option>
            <option value="archived">Arhivirano</option>
          </select>
        </label>
        <button type="submit" className="admin-btn admin-btn--secondary">
          Filtriraj
        </button>
        {filtersActive ? (
          <Link href="/admin/izdelki" className="admin-btn admin-btn--ghost admin-btn--sm">
            Počisti
          </Link>
        ) : null}
      </form>

      {!error && items.length === 0 ? (
        <div className="admin-empty admin-section">
          <p>Ni izdelkov za ta filter.</p>
          <Link href="/admin/izdelki/nov" className="admin-btn admin-btn--primary">
            Dodaj parfum
          </Link>
        </div>
      ) : null}

      {items.length > 0 ? (
        <>
          <div className="admin-table-wrap admin-desktop-only">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Izdelek</th>
                  <th>Znamka</th>
                  <th data-align="right">Variante</th>
                  <th data-align="right">Cena</th>
                  <th>Status</th>
                  <th>Posodobljeno</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="admin-row-products">
                    <td>
                      <div className="admin-product-cell">
                        <div className="admin-thumb">
                          {item.imageSrc ? (
                            <Image
                              src={item.imageSrc}
                              alt=""
                              fill
                              sizes="48px"
                              className="admin-thumb-img"
                            />
                          ) : null}
                        </div>
                        <div className="admin-product-text">
                          <span className="admin-product-name">{item.name}</span>
                          <span className="admin-product-sub">{item.slug}</span>
                        </div>
                      </div>
                    </td>
                    <td>{item.brand}</td>
                    <td data-align="right" className="admin-num">
                      {item.variantCount}
                    </td>
                    <td data-align="right" className="admin-num">
                      {item.priceCentsMin == null
                        ? "—"
                        : item.priceCentsMax != null &&
                            item.priceCentsMax !== item.priceCentsMin
                          ? `${formatEurFromCents(item.priceCentsMin)} – ${formatEurFromCents(item.priceCentsMax)}`
                          : formatEurFromCents(item.priceCentsMin)}
                    </td>
                    <td>
                      <span style={{ display: "inline-flex", gap: "0.35rem", flexWrap: "wrap" }}>
                        <AdminStatusBadge tone={item.publicationStatus}>
                          {STATUS_LABEL[item.publicationStatus] ??
                            item.publicationStatus}
                        </AdminStatusBadge>
                        {item.isFeatured ? (
                          <AdminStatusBadge tone="ready">Izbor</AdminStatusBadge>
                        ) : null}
                      </span>
                    </td>
                    <td>
                      <span className="admin-muted admin-num">
                        {formatUpdated(item.updatedAt)}
                      </span>
                    </td>
                    <td>
                      <Link
                        href={`/admin/izdelki/${item.id}`}
                        className="admin-btn admin-btn--secondary admin-btn--sm"
                      >
                        Uredi
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="admin-mobile-list admin-mobile-only">
            {items.map((item) => (
              <Link
                key={item.id}
                href={`/admin/izdelki/${item.id}`}
                className="admin-mobile-card"
              >
                <div className="admin-thumb">
                  {item.imageSrc ? (
                    <Image
                      src={item.imageSrc}
                      alt=""
                      fill
                      sizes="48px"
                      className="admin-thumb-img"
                    />
                  ) : null}
                </div>
                <div className="admin-mobile-card-body">
                  <span className="admin-product-name">{item.name}</span>
                  <div className="admin-mobile-card-meta">
                    <span>{item.brand}</span>
                    <span className="admin-num">
                      {item.priceCentsMin == null
                        ? "—"
                        : formatEurFromCents(item.priceCentsMin)}
                    </span>
                    <AdminStatusBadge tone={item.publicationStatus}>
                      {STATUS_LABEL[item.publicationStatus] ??
                        item.publicationStatus}
                    </AdminStatusBadge>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </>
      ) : null}

      {pages > 1 ? (
        <div className="admin-pagination">
          <div className="admin-page-actions">
            {page > 1 ? (
              <Link
                className="admin-btn admin-btn--secondary admin-btn--sm"
                href={`/admin/izdelki?${qs({ page: String(page - 1) })}`}
              >
                Nazaj
              </Link>
            ) : null}
            {page < pages ? (
              <Link
                className="admin-btn admin-btn--secondary admin-btn--sm"
                href={`/admin/izdelki?${qs({ page: String(page + 1) })}`}
              >
                Naprej
              </Link>
            ) : null}
          </div>
          <span className="admin-muted admin-num">
            Stran {page} / {pages}
          </span>
        </div>
      ) : null}
    </div>
  );
}
