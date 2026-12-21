"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  setClientCatalogSnapshot,
  type CartCatalogEntry,
} from "@/lib/commerce/catalog";
import {
  clearCatalogLocalCache,
  purgeLegacyCatalogImageCache,
} from "@/lib/catalog/client-cache";
import { CATALOG_PREVIEW_NOTICE } from "@/lib/catalog/quota";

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
  preview: boolean;
  authoritative: boolean;
  entries: CartCatalogEntry[];
  products: PublishedProductCard[];
  refresh: () => void;
};

const CatalogContext = createContext<CatalogContextValue | null>(null);

let publishedCatalogInflight: Promise<Response> | null = null;

function fetchPublishedCatalog(): Promise<Response> {
  if (!publishedCatalogInflight) {
    publishedCatalogInflight = fetch("/api/catalog/published").finally(() => {
      publishedCatalogInflight = null;
    });
  }
  return publishedCatalogInflight.then((res) => res.clone());
}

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

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [entries, setEntries] = useState<CartCatalogEntry[]>([]);
  const [products, setProducts] = useState<PublishedProductCard[]>([]);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => {
    clearCatalogLocalCache();
    setReady(false);
    setError(null);
    setPreview(false);
    setTick((n) => n + 1);
  }, []);

  useEffect(() => {
    // Purge legacy localStorage catalog cache and the retired image Cache API.
    clearCatalogLocalCache();
    void purgeLegacyCatalogImageCache();
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetchPublishedCatalog()
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !data?.ok) {
          setClientCatalogSnapshot([]);
          setEntries([]);
          setProducts([]);
          setPreview(false);
          setError(data?.error ?? "Katalog trenutno ni na voljo.");
          setReady(true);
          return;
        }
        const nextEntries = (data.entries ?? []) as CartCatalogEntry[];
        const nextProducts = (data.products ?? []) as PublishedProductCard[];
        applyCatalog(nextEntries, nextProducts, setEntries, setProducts);
        const isPreview = data.preview === true || data.authoritative === false;
        setPreview(isPreview);
        setError(isPreview ? CATALOG_PREVIEW_NOTICE : null);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setClientCatalogSnapshot([]);
        setEntries([]);
        setProducts([]);
        setPreview(false);
        setError("Katalog trenutno ni na voljo.");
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
      preview,
      authoritative: ready && !preview && !error,
      entries,
      products,
      refresh,
    }),
    [ready, error, preview, entries, products, refresh]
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
