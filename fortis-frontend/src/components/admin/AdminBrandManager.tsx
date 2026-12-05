"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { CatalogBrand } from "@/lib/catalog/types";

export function AdminBrandManager({
  initialBrands,
}: {
  initialBrands: CatalogBrand[];
}) {
  const router = useRouter();
  const [brands, setBrands] = useState(initialBrands);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [logoPath, setLogoPath] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function onCreate(e: FormEvent) {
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
          name,
          displayName: displayName || name.toUpperCase(),
          logoPath: logoPath || null,
          isActive: true,
          sortOrder: brands.length,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setName("");
      setDisplayName("");
      setLogoPath("");
      setMsg("Znamka shranjena.");
      setPending(false);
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
      <h1 className="shop-title">Znamke</h1>
      <p className="shop-lead">
        Brisanje znamke z izdelki ni dovoljeno — deaktivirajte jo. Obstojče
        povezave in URL-ji ostanejo.
      </p>
      {error ? <p className="shop-banner shop-banner--error">{error}</p> : null}
      {msg ? <p className="shop-banner">{msg}</p> : null}

      <form className="admin-product-editor" onSubmit={onCreate}>
        <h2 className="shop-section-title">Nova znamka</h2>
        <div className="admin-form-grid">
          <label>
            Ime
            <input className="shop-input" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            Prikazno ime
            <input className="shop-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </label>
          <label>
            Logo pot/URL
            <input className="shop-input" value={logoPath} onChange={(e) => setLogoPath(e.target.value)} />
          </label>
        </div>
        <button type="submit" className="shop-primary" disabled={pending}>
          Dodaj
        </button>
      </form>

      <div className="admin-table-wrap" style={{ marginTop: "2rem" }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Ime</th>
              <th>Slug</th>
              <th>Vrstni red</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {brands.map((b) => (
              <tr key={b.id}>
                <td data-label="Ime">{b.name}</td>
                <td data-label="Slug">{b.slug}</td>
                <td data-label="Vrstni red">{b.sortOrder}</td>
                <td data-label="Status">{b.isActive ? "Aktivna" : "Neaktivna"}</td>
                <td data-label="Uredi">
                  <button
                    type="button"
                    className="shop-secondary"
                    disabled={pending}
                    onClick={() => void toggleActive(b)}
                  >
                    {b.isActive ? "Deaktiviraj" : "Aktiviraj"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
