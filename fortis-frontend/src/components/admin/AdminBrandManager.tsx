"use client";

import Image from "next/image";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { CatalogBrand } from "@/lib/catalog/types";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

type EditorMode = "create" | "edit" | null;

export function AdminBrandManager({
  initialBrands,
}: {
  initialBrands: CatalogBrand[];
}) {
  const router = useRouter();
  const [brands, setBrands] = useState(initialBrands);
  const [mode, setMode] = useState<EditorMode>(null);
  const [editing, setEditing] = useState<CatalogBrand | null>(null);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [slug, setSlug] = useState("");
  const [logoPath, setLogoPath] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [isActive, setIsActive] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [seenBrands, setSeenBrands] = useState(initialBrands);
  if (seenBrands !== initialBrands) {
    setSeenBrands(initialBrands);
    setBrands(initialBrands);
  }

  function closeEditor() {
    setMode(null);
    setEditing(null);
  }

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending) closeEditor();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [mode, pending]);

  function openCreate() {
    setMode("create");
    setEditing(null);
    setName("");
    setDisplayName("");
    setSlug("");
    setLogoPath("");
    setSortOrder(String(brands.length));
    setIsActive(true);
    setError(null);
    setMsg(null);
  }

  function openEdit(brand: CatalogBrand) {
    setMode("edit");
    setEditing(brand);
    setName(brand.name);
    setDisplayName(brand.displayName);
    setSlug(brand.slug);
    setLogoPath(brand.logoPath ?? "");
    setSortOrder(String(brand.sortOrder));
    setIsActive(brand.isActive);
    setError(null);
    setMsg(null);
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/catalog/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing?.id,
          name,
          displayName: displayName || name.toUpperCase(),
          logoPath: logoPath || null,
          sortOrder: Number.parseInt(sortOrder, 10) || 0,
          isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setMsg("Shranjeno.");
      setPending(false);
      closeEditor();
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
      setPending(false);
    }
  }

  async function toggleActive(brand: CatalogBrand) {
    setPending(true);
    setError(null);
    const res = await fetch("/api/admin/catalog/brands", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: brand.id,
        name: brand.name,
        displayName: brand.displayName,
        description: brand.description,
        logoPath: brand.logoPath,
        sortOrder: brand.sortOrder,
        isActive: !brand.isActive,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Posodobitev ni uspela.");
      return;
    }
    setBrands((prev) =>
      prev.map((b) => (b.id === brand.id ? { ...b, isActive: !b.isActive } : b))
    );
    router.refresh();
  }

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Znamke</h1>
          <p className="admin-lead">
            {brands.length} znamk. Znamke z izdelki deaktivirajte namesto brisanja.
          </p>
        </div>
        <div className="admin-page-actions">
          <button
            type="button"
            className="admin-btn admin-btn--primary"
            onClick={openCreate}
          >
            Dodaj znamko
          </button>
        </div>
      </div>

      {error ? <p className="admin-banner admin-banner--error">{error}</p> : null}
      {msg ? <p className="admin-banner admin-banner--ok">{msg}</p> : null}

      {brands.length === 0 ? (
        <div className="admin-empty admin-section">
          <p>Ni znamk.</p>
          <button
            type="button"
            className="admin-btn admin-btn--primary"
            onClick={openCreate}
          >
            Dodaj znamko
          </button>
        </div>
      ) : (
        <>
          <div className="admin-table-wrap admin-desktop-only">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Znamka</th>
                  <th>Slug</th>
                  <th data-align="right">Vrstni red</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {brands.map((b) => (
                  <tr key={b.id} className="admin-row-stock">
                    <td>
                      <div className="admin-product-cell">
                        <div className="admin-thumb">
                          {b.logoPath ? (
                            <Image
                              src={b.logoPath}
                              alt=""
                              fill
                              sizes="48px"
                              className="admin-thumb-img"
                            />
                          ) : null}
                        </div>
                        <div className="admin-product-text">
                          <span className="admin-product-name">{b.name}</span>
                          <span className="admin-product-sub">
                            {b.displayName}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="admin-muted">{b.slug}</span>
                    </td>
                    <td data-align="right" className="admin-num">
                      {b.sortOrder}
                    </td>
                    <td>
                      <AdminStatusBadge tone={b.isActive ? "active" : "inactive"}>
                        {b.isActive ? "Aktivna" : "Neaktivna"}
                      </AdminStatusBadge>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "0.35rem" }}>
                        <button
                          type="button"
                          className="admin-btn admin-btn--secondary admin-btn--sm"
                          onClick={() => openEdit(b)}
                        >
                          Uredi
                        </button>
                        <button
                          type="button"
                          className={`admin-btn admin-btn--sm ${
                            b.isActive
                              ? "admin-btn--danger"
                              : "admin-btn--ghost"
                          }`}
                          disabled={pending}
                          onClick={() => void toggleActive(b)}
                        >
                          {b.isActive ? "Deaktiviraj" : "Aktiviraj"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="admin-mobile-list admin-mobile-only">
            {brands.map((b) => (
              <div key={b.id} className="admin-mobile-card">
                <div className="admin-thumb">
                  {b.logoPath ? (
                    <Image
                      src={b.logoPath}
                      alt=""
                      fill
                      sizes="48px"
                      className="admin-thumb-img"
                    />
                  ) : null}
                </div>
                <div className="admin-mobile-card-body">
                  <span className="admin-product-name">{b.name}</span>
                  <div className="admin-mobile-card-meta">
                    <span>{b.slug}</span>
                    <AdminStatusBadge tone={b.isActive ? "active" : "inactive"}>
                      {b.isActive ? "Aktivna" : "Neaktivna"}
                    </AdminStatusBadge>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-btn admin-btn--secondary admin-btn--sm"
                  onClick={() => openEdit(b)}
                >
                  Uredi
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {mode ? (
        <>
          <button
            type="button"
            className="admin-drawer-backdrop"
            aria-label="Zapri"
            onClick={() => !pending && closeEditor()}
          />
          <aside
            className="admin-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-brand-title"
          >
            <div className="admin-panel-header">
              <h2 className="admin-panel-title" id="admin-brand-title">
                {mode === "create" ? "Nova znamka" : "Uredi znamko"}
              </h2>
              <button
                type="button"
                className="admin-panel-close"
                aria-label="Zapri"
                onClick={() => !pending && closeEditor()}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={onSave} style={{ display: "grid", gap: "1rem" }}>
              {error ? (
                <p className="admin-banner admin-banner--error">{error}</p>
              ) : null}
              <label className="admin-field">
                <span className="admin-label">Ime</span>
                <input
                  className="admin-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
              <label className="admin-field">
                <span className="admin-label">Prikazno ime</span>
                <input
                  className="admin-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </label>
              {mode === "edit" ? (
                <label className="admin-field">
                  <span className="admin-label">Slug</span>
                  <input className="admin-input" value={slug} readOnly />
                  <span className="admin-helper">Slug se ne spreminja tukaj.</span>
                </label>
              ) : null}
              <label className="admin-field">
                <span className="admin-label">Logo pot / URL</span>
                <input
                  className="admin-input"
                  value={logoPath}
                  onChange={(e) => setLogoPath(e.target.value)}
                />
              </label>
              <label className="admin-field">
                <span className="admin-label">Vrstni red</span>
                <input
                  className="admin-input admin-num"
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                />
              </label>
              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Aktivna
              </label>
              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  className="admin-btn admin-btn--secondary"
                  onClick={() => !pending && closeEditor()}
                  disabled={pending}
                >
                  Prekliči
                </button>
                <button
                  type="submit"
                  className="admin-btn admin-btn--primary"
                  disabled={pending}
                  style={{ flex: 1 }}
                >
                  {pending ? "Shranjujem…" : "Shrani"}
                </button>
              </div>
            </form>
          </aside>
        </>
      ) : null}
    </div>
  );
}
