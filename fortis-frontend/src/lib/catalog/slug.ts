/** Stable URL/filter slug from a brand or product name. */
export function slugifyCatalogLabel(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function normalizeVolumeKey(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/,/g, ".");
}

export function buildVariantId(slug: string, volumeLabel: string): string {
  return `${slug}:${normalizeVolumeKey(volumeLabel)}`;
}
