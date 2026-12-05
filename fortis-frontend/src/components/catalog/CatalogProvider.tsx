"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  setClientCatalogSnapshot,
  type CartCatalogEntry,
} from "@/lib/commerce/catalog";
import {
  clearCatalogLocalCache,
  isCatalogCacheFresh,
  prefetchCatalogImages,
  readCatalogLocalCache,
  writeCatalogLocalCache,
} from "@/lib/catalog/client-cache";

type PublishedProductCard = {
  slug: string;
  name: string;
  brand: string;
  brandSlug: string;
  brandDisplayName: string;
  brandLogoPath: string | null;
  imageSrc: string;
  alt: string;
  imageClassName: string | null;
  families: string[];
  description: string;
  shortDescription: string;
  notes: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  ingredients: string;
  metaVolume: string;
  metaConcentration: string;
  priceCentsMin: number | null;
  priceCentsMax: number | null;
  isFeatured: boolean;
  featuredRank: number;
  variants: Array<{ id: string; volumeLabel: string; unitCents: number }>;
};

type CatalogContextValue = {
  ready: boolean;
  error: string | null;
  entries: CartCatalogEntry[];
  products: PublishedProductCard[];
  refresh: () => void;
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

function applyCatalog(
  entries: CartCatalogEntry[],
  products: PublishedProductCard[],
  setEntries: (e: CartCatalogEntry[]) => void,
  setProducts: (p: PublishedProductCard[]) => void
) {
  setClientCatalogSnapshot(entries);
  setEntries(entries);
  setProducts(products);
}

function collectImageUrls(products: PublishedProductCard[]): string[] {
  const urls: string[] = [];
  for (const p of products) {
    if (p.imageSrc) urls.push(p.imageSrc);
    if (p.brandLogoPath) urls.push(p.brandLogoPath);
  }
  return urls;
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<CartCatalogEntry[]>([]);
  const [products, setProducts] = useState<PublishedProductCard[]>([]);
  const [tick, setTick] = useState(0);
  const prefetchGen = useRef(0);

  const refresh = useCallback(() => {
    clearCatalogLocalCache();
    setTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const cached = readCatalogLocalCache();
    if (cached && cached.products.length) {
      applyCatalog(
        cached.entries as CartCatalogEntry[],
        cached.products as PublishedProductCard[],
        setEntries,
        setProducts
      );
      setError(null);
      setReady(true);

      const gen = ++prefetchGen.current;
      void prefetchCatalogImages(
        collectImageUrls(cached.products as PublishedProductCard[])
      ).then(() => {
        if (cancelled || gen !== prefetchGen.current) return;
      });

      if (isCatalogCacheFresh(cached) && tick === 0) {
        // Soft revalidate in background without blocking UI
        void fetch("/api/catalog/published")
          .then(async (res) => {
            const data = await res.json().catch(() => null);
            if (cancelled || !res.ok || !data?.ok) return;
            const nextEntries = (data.entries ?? []) as CartCatalogEntry[];
            const nextProducts = (data.products ?? []) as PublishedProductCard[];
            writeCatalogLocalCache({
              entries: nextEntries,
              products: nextProducts,
            });
            applyCatalog(nextEntries, nextProducts, setEntries, setProducts);
            void prefetchCatalogImages(collectImageUrls(nextProducts));
          })
          .catch(() => {
            /* keep cache */
          });
        return () => {
          cancelled = true;
        };
      }
    } else {
      setReady(false);
    }

    setError(null);
    fetch("/api/catalog/published")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !data?.ok) {
          if (!cached?.products.length) {
            setClientCatalogSnapshot([]);
            setEntries([]);
            setProducts([]);
            setError(data?.error ?? "Katalog trenutno ni na voljo.");
          }
          setReady(true);
          return;
        }
        const nextEntries = (data.entries ?? []) as CartCatalogEntry[];
        const nextProducts = (data.products ?? []) as PublishedProductCard[];
        writeCatalogLocalCache({
          entries: nextEntries,
          products: nextProducts,
        });
        applyCatalog(nextEntries, nextProducts, setEntries, setProducts);
        setReady(true);
        void prefetchCatalogImages(collectImageUrls(nextProducts));
      })
      .catch(() => {
        if (cancelled) return;
        if (!cached?.products.length) {
          setClientCatalogSnapshot([]);
          setEntries([]);
          setProducts([]);
          setError("Katalog trenutno ni na voljo.");
        }
        setReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [tick]);

  const value = useMemo(
    () => ({
      ready,
      error,
      entries,
      products,
      refresh,
    }),
    [ready, error, entries, products, refresh]
  );

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function usePublishedCatalog() {
  const ctx = useContext(CatalogContext);
  if (!ctx) {
    throw new Error("usePublishedCatalog must be used within CatalogProvider");
  }
  return ctx;
}
