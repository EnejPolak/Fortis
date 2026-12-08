"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AdminStockForm } from "@/components/admin/AdminStockForm";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

export type AdminInventoryRow = {
  variantId: string;
  slug: string;
  brand: string;
  name: string;
  imageSrc: string;
  volumeLabel: string;
  catalogueCents: number;
  sku: string;
  unitCentsOverride: number | null;
  shippingWeightGrams: number | null;
  isActive: boolean;
  available: number;
  reserved: number;
  physical: number;
  exists: boolean;
  waitingSubscribers: number;
};

type AvailabilityFilter = "all" | "low" | "soldout" | "waiting";
type ActiveFilter = "all" | "active" | "inactive";

export function AdminInventoryTable({ rows }: { rows: AdminInventoryRow[] }) {
  const [q, setQ] = useState("");
  const [availability, setAvailability] = useState<AvailabilityFilter>("all");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [editing, setEditing] = useState<AdminInventoryRow | null>(null);

  // Keep the open drawer in sync after router.refresh() without resetting filters.
  useEffect(() => {
    if (!editing) return;
    const next = rows.find((r) => r.variantId === editing.variantId);
    if (next && next !== editing) setEditing(next);
  }, [rows, editing]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((row) => {
      if (availability === "soldout" && row.available > 0) return false;
      if (availability === "low" && !(row.available > 0 && row.available <= 2)) {
        return false;
      }
      if (availability === "waiting" && row.waitingSubscribers <= 0) return false;
      if (activeFilter === "active" && !row.isActive) return false;
      if (activeFilter === "inactive" && row.isActive) return false;
      if (!needle) return true;
      const hay = [
        row.brand,
        row.name,
        row.slug,
        row.variantId,
        row.sku,
        row.volumeLabel,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, q, availability, activeFilter]);

  const filtersActive =
    q.trim() !== "" || availability !== "all" || activeFilter !== "all";

  return (
    <div>
      <div className="admin-toolbar">
        <div className="admin-search">
          <Search aria-hidden />
          <input
            className="admin-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Išči parfum, znamko, SKU…"
            autoComplete="off"
            aria-label="Iskanje"
          />
        </div>
        <label className="admin-toolbar-field">
          <span className="admin-label">Razpoložljivost</span>
          <select
            className="admin-select"
            value={availability}
            onChange={(e) =>
              setAvailability(e.target.value as AvailabilityFilter)
            }
          >
            <option value="all">Vse</option>
            <option value="low">Nizka zaloga (1–2)</option>
            <option value="soldout">Razprodano (0)</option>
            <option value="waiting">S čakajočimi obvestili</option>
          </select>
        </label>
        <label className="admin-toolbar-field">
          <span className="admin-label">Aktivnost</span>
          <select
            className="admin-select"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value as ActiveFilter)}
          >
            <option value="all">Vse</option>
            <option value="active">Aktivni</option>
            <option value="inactive">Neaktivni</option>
          </select>
        </label>
        {filtersActive ? (
          <button
            type="button"
            className="admin-btn admin-btn--ghost admin-btn--sm"
            onClick={() => {
              setQ("");
              setAvailability("all");
              setActiveFilter("all");
            }}
          >
            Počisti filtre
          </button>
        ) : null}
        <p className="admin-toolbar-count">
          {filtered.length} / {rows.length}
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="admin-empty admin-section">
          <p>Ni rezultatov za izbrane filtre.</p>
        </div>
      ) : (
        <>
          <div className="admin-table-wrap admin-desktop-only">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Izdelek</th>
                  <th>Volumen</th>
                  <th>SKU</th>
                  <th data-align="right">Fizično</th>
                  <th data-align="right">Rezervirano</th>
                  <th data-align="right">Na voljo</th>
                  <th data-align="right">Čakajoči</th>
                  <th data-align="right">Teža (g)</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.variantId} className="admin-row-stock">
                    <td>
                      <div className="admin-product-cell">
                        <div className="admin-thumb">
                          {row.imageSrc ? (
                            <Image
                              src={row.imageSrc}
                              alt=""
                              fill
                              sizes="48px"
                              quality={85}
                              className="admin-thumb-img"
                            />
                          ) : null}
                        </div>
                        <div className="admin-product-text">
                          <span className="admin-product-name">
                            {row.brand} — {row.name}
                          </span>
                          <span className="admin-product-sub">{row.slug}</span>
                        </div>
                      </div>
                    </td>
                    <td>{row.volumeLabel}</td>
                    <td>{row.sku || "—"}</td>
                    <td data-align="right" className="admin-num">
                      {row.exists ? row.physical : "—"}
                    </td>
                    <td data-align="right" className="admin-num">
                      {row.exists ? row.reserved : "—"}
                    </td>
                    <td
                      data-align="right"
                      className={`admin-num ${
                        row.available <= 0
                          ? "admin-stock-out"
                          : row.available <= 2
                            ? "admin-stock-warn"
                            : ""
                      }`}
                    >
                      {row.exists ? row.available : "—"}
                    </td>
                    <td data-align="right" className="admin-num">
                      {row.waitingSubscribers > 0 ? (
                        <Link
                          href={`/admin/zaloga/obvestila/${encodeURIComponent(row.variantId)}`}
                          className="admin-link"
                        >
                          {row.waitingSubscribers}
                        </Link>
                      ) : (
                        "0"
                      )}
                    </td>
                    <td data-align="right" className="admin-num">
                      {row.shippingWeightGrams != null
                        ? row.shippingWeightGrams
                        : "—"}
                    </td>
                    <td>
                      <AdminStatusBadge
                        tone={row.isActive ? "active" : "inactive"}
                      >
                        {row.isActive ? "Aktiven" : "Neaktiven"}
                      </AdminStatusBadge>
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          type="button"
                          className="admin-btn admin-btn--secondary admin-btn--sm"
                          onClick={() => setEditing(row)}
                        >
                          Uredi zalogo
                        </button>
                        <Link
                          href={`/admin/zaloga/obvestila/${encodeURIComponent(row.variantId)}`}
                          className="admin-btn admin-btn--ghost admin-btn--sm"
                        >
                          Obvestila
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="admin-mobile-list admin-mobile-only">
            {filtered.map((row) => (
              <div key={row.variantId} className="admin-mobile-card">
                <div className="admin-thumb">
                  {row.imageSrc ? (
                    <Image
                      src={row.imageSrc}
                      alt=""
                      fill
                      sizes="48px"
                      className="admin-thumb-img"
                    />
                  ) : null}
                </div>
                <div className="admin-mobile-card-body">
                  <span className="admin-product-name">
                    {row.brand} — {row.name}
                  </span>
                  <div className="admin-mobile-card-meta">
                    <span>{row.volumeLabel}</span>
                    <span
                      className={`admin-num ${
                        row.available <= 0 ? "admin-stock-out" : ""
                      }`}
                    >
                      Na voljo {row.exists ? row.available : "—"}
                    </span>
                    <span>Čakajoči {row.waitingSubscribers}</span>
                    <AdminStatusBadge
                      tone={row.isActive ? "active" : "inactive"}
                    >
                      {row.isActive ? "Aktiven" : "Neaktiven"}
                    </AdminStatusBadge>
                  </div>
                </div>
                <div className="admin-row-actions">
                  <button
                    type="button"
                    className="admin-btn admin-btn--secondary admin-btn--sm"
                    onClick={() => setEditing(row)}
                  >
                    Uredi
                  </button>
                  <Link
                    href={`/admin/zaloga/obvestila/${encodeURIComponent(row.variantId)}`}
                    className="admin-btn admin-btn--ghost admin-btn--sm"
                  >
                    Obvestila
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {editing ? (
        <AdminStockForm
          open
          onClose={() => setEditing(null)}
          variantId={editing.variantId}
          slug={editing.slug}
          brand={editing.brand}
          name={editing.name}
          volumeLabel={editing.volumeLabel}
          catalogueCents={editing.catalogueCents}
          initialStock={editing.available}
          initialActive={editing.isActive}
          initialSku={editing.sku}
          initialOverrideCents={editing.unitCentsOverride}
          initialShippingWeightGrams={editing.shippingWeightGrams}
          exists={editing.exists}
          reserved={editing.reserved}
        />
      ) : null}
    </div>
  );
}
