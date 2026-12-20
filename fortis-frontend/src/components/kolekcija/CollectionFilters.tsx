"use client";

import { SCENT_FAMILY_OPTIONS, type ScentFamilySlug } from "@/data/scent-families";
import {
  countActiveFilters,
  isFiltersEmpty,
  type BrandFilterOption,
  type KolekcijaFilterState,
} from "@/lib/kolekcija-filter";
import { perfumeCountLabel } from "@/lib/sl-plural";
import { SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FilterCheckbox } from "./FilterCheckbox";

type PanelKey = "brand" | "family" | null;

type Props = {
  filters: KolekcijaFilterState;
  onChange: (next: KolekcijaFilterState) => void;
  brandOptions: BrandFilterOption[];
  resultCount: number;
};

function toggleInList<T extends string>(list: T[], value: T, on: boolean): T[] {
  if (on) return list.includes(value) ? list : [...list, value];
  return list.filter((v) => v !== value);
}

export function CollectionFilters({
  filters,
  onChange,
  brandOptions,
  resultCount,
}: Props) {
  const baseId = useId();
  const barRef = useRef<HTMLDivElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const [openPanel, setOpenPanel] = useState<PanelKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeCount = countActiveFilters(filters);
  const hasFilters = !isFiltersEmpty(filters);

  const closeAll = useCallback(() => {
    setOpenPanel(null);
    setMobileOpen(false);
  }, []);

  const openMobile = useCallback(() => {
    window.dispatchEvent(new CustomEvent("fortis:filters-opened"));
    setMobileOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeAll]);

  useEffect(() => {
    if (!openPanel) return;
    const onPointer = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpenPanel(null);
    };
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [openPanel]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    drawerCloseRef.current?.focus();
    const trigger = mobileTriggerRef.current;
    return () => {
      trigger?.focus();
    };
  }, [mobileOpen]);

  // Close filters when navigation menu opens (and vice versa via Navbar).
  useEffect(() => {
    const onMenuOpened = () => closeAll();
    window.addEventListener("fortis:menu-opened", onMenuOpened);
    return () => window.removeEventListener("fortis:menu-opened", onMenuOpened);
  }, [closeAll]);

  const reset = () => onChange({ brands: [], families: [] });

  const setBrand = (slug: string, checked: boolean) => {
    onChange({
      ...filters,
      brands: toggleInList(filters.brands, slug, checked),
    });
  };

  const setFamily = (slug: ScentFamilySlug, checked: boolean) => {
    onChange({
      ...filters,
      families: toggleInList(filters.families, slug, checked),
    });
  };

  const brandLabelBySlug = (slug: string) =>
    brandOptions.find((b) => b.slug === slug)?.label ?? slug;

  const familyLabelBySlug = (slug: ScentFamilySlug) =>
    SCENT_FAMILY_OPTIONS.find((f) => f.slug === slug)?.label ?? slug;

  const brandTriggerLabel =
    filters.brands.length > 0 ? `Znamka · ${filters.brands.length}` : "Znamka";
  const familyTriggerLabel =
    filters.families.length > 0
      ? `Družina vonja · ${filters.families.length}`
      : "Družina vonja";

  const mobileFilterLabel =
    activeCount > 0 ? `Filtri (${activeCount})` : "Filtri";

  const checkboxGroups = (
    <>
      <div className="kolekcija-filter-group">
        <p className="kolekcija-filter-group-title" id={`${baseId}-group-brand`}>
          Znamka
        </p>
        <div
          className="kolekcija-filter-group-list"
          role="group"
          aria-labelledby={`${baseId}-group-brand`}
        >
          {brandOptions.map((opt) => (
            <FilterCheckbox
              key={opt.slug}
              id={`${baseId}-brand-${opt.slug}`}
              label={opt.label}
              checked={filters.brands.includes(opt.slug)}
              onChange={(checked) => setBrand(opt.slug, checked)}
            />
          ))}
        </div>
      </div>
      <div className="kolekcija-filter-group">
        <p
          className="kolekcija-filter-group-title"
          id={`${baseId}-group-family`}
        >
          Družina vonja
        </p>
        <div
          className="kolekcija-filter-group-list"
          role="group"
          aria-labelledby={`${baseId}-group-family`}
        >
          {SCENT_FAMILY_OPTIONS.map((opt) => (
            <FilterCheckbox
              key={opt.slug}
              id={`${baseId}-family-${opt.slug}`}
              label={opt.label}
              checked={filters.families.includes(opt.slug)}
              onChange={(checked) => setFamily(opt.slug, checked)}
            />
          ))}
        </div>
      </div>
    </>
  );

  return (
    <div className="kolekcija-filters" ref={barRef}>
      <div className="kolekcija-filters-bar kolekcija-filters-bar--desktop">
        <span className="kolekcija-filters-title">Filtri</span>
        <div className="kolekcija-filters-triggers">
          <div className="kolekcija-filter-dropdown-wrap">
            <button
              type="button"
              className={`kolekcija-filter-trigger${openPanel === "brand" ? " kolekcija-filter-trigger--open" : ""}${filters.brands.length ? " kolekcija-filter-trigger--active" : ""}`}
              aria-expanded={openPanel === "brand"}
              aria-controls={`${baseId}-panel-brand`}
              onClick={() =>
                setOpenPanel((p) => (p === "brand" ? null : "brand"))
              }
            >
              {brandTriggerLabel}
            </button>
            {openPanel === "brand" ? (
              <div
                id={`${baseId}-panel-brand`}
                className="kolekcija-filter-panel"
                role="region"
                aria-label="Filter znamka"
              >
                <div className="kolekcija-filter-group-list kolekcija-filter-group-list--panel">
                  {brandOptions.map((opt) => (
                    <FilterCheckbox
                      key={opt.slug}
                      id={`${baseId}-desk-brand-${opt.slug}`}
                      label={opt.label}
                      checked={filters.brands.includes(opt.slug)}
                      onChange={(checked) => setBrand(opt.slug, checked)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <div className="kolekcija-filter-dropdown-wrap">
            <button
              type="button"
              className={`kolekcija-filter-trigger${openPanel === "family" ? " kolekcija-filter-trigger--open" : ""}${filters.families.length ? " kolekcija-filter-trigger--active" : ""}`}
              aria-expanded={openPanel === "family"}
              aria-controls={`${baseId}-panel-family`}
              onClick={() =>
                setOpenPanel((p) => (p === "family" ? null : "family"))
              }
            >
              {familyTriggerLabel}
            </button>
            {openPanel === "family" ? (
              <div
                id={`${baseId}-panel-family`}
                className="kolekcija-filter-panel"
                role="region"
                aria-label="Filter družina vonja"
              >
                <div className="kolekcija-filter-group-list kolekcija-filter-group-list--panel">
                  {SCENT_FAMILY_OPTIONS.map((opt) => (
                    <FilterCheckbox
                      key={opt.slug}
                      id={`${baseId}-desk-family-${opt.slug}`}
                      label={opt.label}
                      checked={filters.families.includes(opt.slug)}
                      onChange={(checked) => setFamily(opt.slug, checked)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
        <div className="kolekcija-filters-bar-end">
          {hasFilters ? (
            <button
              type="button"
              className="kolekcija-filter-reset"
              onClick={reset}
            >
              Vse znamke
            </button>
          ) : null}
        </div>
      </div>

      <div className="kolekcija-filters-toolbar">
        <button
          ref={mobileTriggerRef}
          type="button"
          className="kolekcija-filters-toolbar-btn"
          aria-expanded={mobileOpen}
          aria-controls={`${baseId}-drawer`}
          onClick={openMobile}
        >
          <SlidersHorizontal
            className="kolekcija-filters-toolbar-icon"
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{mobileFilterLabel}</span>
        </button>
        <div className="kolekcija-filters-toolbar-meta">
          <span className="kolekcija-filters-toolbar-count">
            {perfumeCountLabel(resultCount)}
          </span>
          {hasFilters ? (
            <button
              type="button"
              className="kolekcija-filters-toolbar-clear"
              onClick={reset}
            >
              Počisti
            </button>
          ) : null}
        </div>
      </div>

      {hasFilters ? (
        <div className="kolekcija-filter-tags" aria-label="Aktivni filtri">
          {filters.brands.map((slug) => (
            <button
              key={`b-${slug}`}
              type="button"
              className="kolekcija-filter-tag"
              onClick={() => setBrand(slug, false)}
            >
              {brandLabelBySlug(slug)} <span aria-hidden="true">×</span>
            </button>
          ))}
          {filters.families.map((slug) => (
            <button
              key={`f-${slug}`}
              type="button"
              className="kolekcija-filter-tag"
              onClick={() => setFamily(slug, false)}
            >
              {familyLabelBySlug(slug)} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : null}

      {mobileOpen ? (
        <div className="kolekcija-filter-drawer-root" role="presentation">
          <button
            type="button"
            className="kolekcija-filter-drawer-backdrop"
            aria-label="Zapri filtre"
            onClick={closeAll}
          />
          <div
            id={`${baseId}-drawer`}
            className="kolekcija-filter-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Filtri"
          >
            <div className="kolekcija-filter-drawer-head">
              <span className="kolekcija-filter-drawer-title">Filtri</span>
              <button
                ref={drawerCloseRef}
                type="button"
                className="kolekcija-filter-drawer-close"
                aria-label="Zapri filtre"
                onClick={closeAll}
              >
                <X size={20} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
            <div className="kolekcija-filter-drawer-body">{checkboxGroups}</div>
            <div className="kolekcija-filter-drawer-foot">
              <button
                type="button"
                className="kolekcija-filter-drawer-apply"
                onClick={closeAll}
              >
                Prikaži {perfumeCountLabel(resultCount)}
              </button>
              {hasFilters ? (
                <button
                  type="button"
                  className="kolekcija-filter-drawer-reset"
                  onClick={reset}
                >
                  Počisti filtre
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
