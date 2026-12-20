/**
 * Client-side catalog helpers.
 * Catalog metadata is fetched separately from image bytes.
 * The old Cache API image store is retired; only that named cache is removed.
 */

export const CATALOG_STORAGE_KEY = "fortis.catalog.published.v1";
export const CATALOG_TTL_MS = 15 * 60 * 1000; // 15 min soft TTL
export const IMAGE_CACHE_NAME = "fortis-catalog-images-v1";

export type CachedCatalogPayload = {
  savedAt: number;
  entries: unknown[];
  products: unknown[];
};

export function readCatalogLocalCache(): CachedCatalogPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCatalogPayload;
    if (
      !parsed ||
      typeof parsed.savedAt !== "number" ||
      !Array.isArray(parsed.entries) ||
      !Array.isArray(parsed.products)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isCatalogCacheFresh(
  cache: CachedCatalogPayload,
  ttlMs = CATALOG_TTL_MS
): boolean {
  return Date.now() - cache.savedAt < ttlMs;
}

export function writeCatalogLocalCache(payload: {
  entries: unknown[];
  products: unknown[];
}): void {
  if (typeof window === "undefined") return;
  try {
    const body: CachedCatalogPayload = {
      savedAt: Date.now(),
      entries: payload.entries,
      products: payload.products,
    };
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(body));
  } catch {
    // Quota / private mode — ignore
  }
}

export function clearCatalogLocalCache(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(CATALOG_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Drop only the legacy catalog image Cache API entry. */
export async function purgeLegacyCatalogImageCache(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    await caches.delete(IMAGE_CACHE_NAME);
  } catch {
    // Cache API may be unavailable in private mode.
  }
}
