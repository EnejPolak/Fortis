/**
 * Client-side catalog + image caching.
 * - Catalog JSON → localStorage (avoids repeat /api/catalog → Supabase DB)
 * - Image bytes → Cache API (localStorage cannot hold product photos)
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

function isCacheableImageUrl(src: string): boolean {
  if (!src || src.startsWith("data:") || src.startsWith("blob:")) return false;
  try {
    const u = new URL(src, window.location.origin);
    return (
      u.protocol === "https:" &&
      (u.hostname.endsWith(".supabase.co") ||
        u.pathname.startsWith("/storage/"))
    );
  } catch {
    return false;
  }
}

/** Warm Cache API for catalog image URLs (browser-persistent, not localStorage). */
export async function prefetchCatalogImages(
  urls: string[],
  opts?: { concurrency?: number }
): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  const concurrency = opts?.concurrency ?? 4;
  const unique = [...new Set(urls.filter(isCacheableImageUrl))];
  if (!unique.length) return;

  let cache: Cache;
  try {
    cache = await caches.open(IMAGE_CACHE_NAME);
  } catch {
    return;
  }

  let index = 0;
  async function worker() {
    while (index < unique.length) {
      const i = index++;
      const url = unique[i]!;
      try {
        const hit = await cache.match(url);
        if (hit) continue;
        const res = await fetch(url, {
          mode: "cors",
          credentials: "omit",
          cache: "force-cache",
        });
        if (res.ok) {
          await cache.put(url, res.clone());
        }
      } catch {
        // best-effort
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, unique.length) }, () => worker())
  );
}

/** Resolve src from Cache API when available; falls back to network URL. */
export async function resolveCachedImageSrc(src: string): Promise<string> {
  if (typeof window === "undefined" || !("caches" in window)) return src;
  if (!isCacheableImageUrl(src)) return src;
  try {
    const cache = await caches.open(IMAGE_CACHE_NAME);
    let res = await cache.match(src);
    if (!res) {
      const network = await fetch(src, {
        mode: "cors",
        credentials: "omit",
        cache: "force-cache",
      });
      if (!network.ok) return src;
      await cache.put(src, network.clone());
      res = network;
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return src;
  }
}
