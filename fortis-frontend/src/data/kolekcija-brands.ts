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

/** Group consecutive items by brand. Pass display meta from DB when available. */
export function groupKolekcijaItemsByBrand(
  items: KolekcijaItem[],
  metaByBrand?: Map<string, KolekcijaBrandMeta>
): KolekcijaBrandGroup[] {
  const groups: KolekcijaBrandGroup[] = [];

  for (const item of items) {
    const last = groups[groups.length - 1];
    const meta =
      metaByBrand?.get(item.brand) ?? {
        displayName: item.brand.toUpperCase(),
      };
    if (last && last.brand === item.brand) {
      last.items.push(item);
    } else {
      groups.push({
        brand: item.brand,
        meta,
        items: [item],
      });
    }
  }

  return groups;
}
