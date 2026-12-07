import { isScentFamilySlug, type ScentFamilySlug } from "@/data/scent-families";
import type { KolekcijaItem } from "@/data/parfumi";

export type KolekcijaFilterState = {
  brands: string[];
  families: ScentFamilySlug[];
};

export type BrandFilterOption = {
  /** Canonical brands.slug (also used in ?brand= URLs) */
  slug: string;
  /** Exact `KolekcijaItem.brand` value */
  brandKey: string;
  label: string;
};

export function brandToFilterSlug(brand: string): string {
  return brand
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Canonical brand landing (indexable). Collection `?brand=` filters stay as
 * interactive UX but are noindex’d — use this for crawlable brand links.
 */
export function buildKolekcijaBrandHref(brandSlug: string): string {
  const slug = brandSlug.trim();
  if (!slug) return "/kolekcija";
  return `/znamka/${encodeURIComponent(slug)}`;
}

function itemMatchesBrandFilter(
  item: KolekcijaItem,
  brandFilters: string[]
): boolean {
  if (brandFilters.length === 0) return true;
  return brandFilters.some(
    (filter) =>
      filter === item.brandSlug || filter === brandToFilterSlug(item.brand)
  );
}

export function brandFilterLabel(brand: string, displayName?: string): string {
  const display = displayName ?? brand.toUpperCase();
  return display
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function getBrandFilterOptions(
  items: KolekcijaItem[],
  displayNameByBrand?: Map<string, string>
): BrandFilterOption[] {
  const seen = new Set<string>();
  const options: BrandFilterOption[] = [];

  for (const item of items) {
    const slug = item.brandSlug || brandToFilterSlug(item.brand);
    if (seen.has(slug)) continue;
    seen.add(slug);
    options.push({
      slug,
      brandKey: item.brand,
      label: brandFilterLabel(item.brand, displayNameByBrand?.get(item.brand)),
    });
  }

  return options;
}

export function getItemScentFamilies(item: KolekcijaItem): ScentFamilySlug[] {
  return (item.families ?? []).filter(isScentFamilySlug);
}

export function filterKolekcijaItems(
  items: KolekcijaItem[],
  filters: KolekcijaFilterState
): KolekcijaItem[] {
  const { brands, families } = filters;

  return items.filter((item) => {
    const brandMatch = itemMatchesBrandFilter(item, brands);

    const itemFamilies = getItemScentFamilies(item);
    const familyMatch =
      families.length === 0 || families.some((f) => itemFamilies.includes(f));

    return brandMatch && familyMatch;
  });
}

export function countActiveFilters(filters: KolekcijaFilterState): number {
  return filters.brands.length + filters.families.length;
}

export function isFiltersEmpty(filters: KolekcijaFilterState): boolean {
  return filters.brands.length === 0 && filters.families.length === 0;
}

export function parseKolekcijaFiltersFromSearchParams(
  params: URLSearchParams
): KolekcijaFilterState {
  const brands =
    params
      .get("brand")
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean) ?? [];

  const familiesRaw =
    params
      .get("family")
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean) ?? [];

  const families = familiesRaw.filter(isScentFamilySlug);

  return { brands, families };
}

export function buildKolekcijaFilterSearchParams(
  filters: KolekcijaFilterState
): string {
  const params = new URLSearchParams();

  if (filters.brands.length > 0) {
    params.set("brand", [...filters.brands].sort().join(","));
  }
  if (filters.families.length > 0) {
    params.set("family", [...filters.families].sort().join(","));
  }

  return params.toString();
}
