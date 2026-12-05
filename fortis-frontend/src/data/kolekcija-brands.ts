import type { KolekcijaItem } from "./parfumi";

export type KolekcijaBrandMeta = {
  displayName: string;
  logo?: string;
  tagline?: string;
};

export type KolekcijaBrandGroup = {
  brand: string;
  meta: KolekcijaBrandMeta;
  items: KolekcijaItem[];
};

/**
 * Group all products of the same brand into one kolekcija section.
 * Consecutive-only grouping split brands when catalogue sort interleaves them
 * (e.g. Art Brüt → Kinetic → Art Brüt), leaving Disko Disko alone.
 */
export function groupKolekcijaItemsByBrand(
  items: KolekcijaItem[],
  metaByBrand?: Map<string, KolekcijaBrandMeta>
): KolekcijaBrandGroup[] {
  const brandOrder: string[] = [];
  const itemsByBrand = new Map<string, KolekcijaItem[]>();

  for (const item of items) {
    const existing = itemsByBrand.get(item.brand);
    if (existing) {
      existing.push(item);
    } else {
      brandOrder.push(item.brand);
      itemsByBrand.set(item.brand, [item]);
    }
  }

  return brandOrder.map((brand) => ({
    brand,
    meta:
      metaByBrand?.get(brand) ?? {
        displayName: brand.toUpperCase(),
      },
    items: itemsByBrand.get(brand) ?? [],
  }));
}
