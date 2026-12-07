"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { HOMEPAGE_BESTSELLERS_MAX } from "@/lib/catalog/homepage-bestsellers";

export type BestsellerOption = {
  id: string;
  name: string;
  brand: string;
  slug: string;
};

function labelFor(item: BestsellerOption) {
  return `${item.brand} — ${item.name}`;
}

export function AdminBestsellersManager({
  initialSelected,
  available,
}: {
  initialSelected: BestsellerOption[];
  available: BestsellerOption[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(initialSelected);
  const [addId, setAddId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const selectedIds = useMemo(
    () => new Set(selected.map((p) => p.id)),
    [selected]
  );

  const addOptions = useMemo(
    () =>
      available
        .filter((p) => !selectedIds.has(p.id))
        .sort((a, b) =>
          labelFor(a).localeCompare(labelFor(b), "sl", { sensitivity: "base" })
        ),
    [available, selectedIds]
  );

  function move(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= selected.length) return;
    setSelected((prev) => {
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[next];
      copy[next] = tmp;
      return copy;
    });
    setMsg(null);
    setError(null);
  }

  function remove(id: string) {
    setSelected((prev) => prev.filter((p) => p.id !== id));
    setMsg(null);
    setError(null);
  }

  function add() {
    if (!addId || selected.length >= HOMEPAGE_BESTSELLERS_MAX) return;
    const product = available.find((p) => p.id === addId);
    if (!product || selectedIds.has(product.id)) return;
    setSelected((prev) => [...prev, product]);
    setAddId("");
    setMsg(null);
    setError(null);
  }

  async function save() {
    if (pending) return;
    setPending(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/catalog/bestsellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: selected.map((p) => p.id) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Shranjevanje ni uspelo.");
        setPending(false);
        return;
      }
      setMsg("Shranjeno. Domača stran je posodobljena.");
      setPending(false);
      router.refresh();
    } catch {
      setError("Omrežna napaka.");
      setPending(false);
    }
  }

  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Najbolj prodajani</h1>
          <p className="admin-helper">
            Ročni izbor do {HOMEPAGE_BESTSELLERS_MAX} parfumov na domači strani
            (drsnik). Izberi po imenu znamke in parfuma — brez številk.
          </p>
        </div>
        <div className="admin-page-actions">
          <button
            type="button"
            className="admin-btn admin-btn--primary"
            onClick={save}
            disabled={pending}
          >
            {pending ? "Shranjujem…" : "Shrani izbor"}
          </button>
        </div>
      </header>

      {error ? (
        <p className="admin-banner admin-banner--error" role="alert">
          {error}
        </p>
      ) : null}
      {msg ? (
        <p className="admin-banner admin-banner--ok" role="status">
          {msg}
        </p>
      ) : null}

      <section className="admin-section">
        <h2 className="admin-section-title">Trenutni izbor</h2>
        {selected.length === 0 ? (
          <p className="admin-helper">
            Ni izbranih parfumov. Dodaj spodaj — sekcija na domači strani bo
            skrita, dokler je seznam prazen.
          </p>
        ) : (
          <ul className="admin-bestseller-list">
            {selected.map((item, index) => (
              <li key={item.id} className="admin-bestseller-row">
                <div className="admin-bestseller-copy">
                  <p className="admin-bestseller-brand">{item.brand}</p>
                  <p className="admin-bestseller-name">{item.name}</p>
                </div>
                <div className="admin-bestseller-actions">
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost admin-btn--sm"
                    aria-label="Premakni navzgor"
                    disabled={index === 0 || pending}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost admin-btn--sm"
                    aria-label="Premakni navzdol"
                    disabled={index === selected.length - 1 || pending}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost admin-btn--sm"
                    aria-label={`Odstrani ${item.name}`}
                    disabled={pending}
                    onClick={() => remove(item.id)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="admin-section">
        <h2 className="admin-section-title">Dodaj parfum</h2>
        {selected.length >= HOMEPAGE_BESTSELLERS_MAX ? (
          <p className="admin-helper">
            Izbor je poln ({HOMEPAGE_BESTSELLERS_MAX}). Odstrani enega, če želiš
            dodati novega.
          </p>
        ) : (
          <div className="admin-bestseller-add">
            <label className="admin-field" style={{ flex: 1, margin: 0 }}>
              <span className="admin-label">Znamka — parfum</span>
              <select
                className="admin-input"
                value={addId}
                onChange={(e) => setAddId(e.target.value)}
                disabled={pending || addOptions.length === 0}
              >
                <option value="">Izberi parfum…</option>
                {addOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {labelFor(p)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={add}
              disabled={!addId || pending}
            >
              <Plus size={16} aria-hidden="true" />
              Dodaj
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
