"use client";

import {
  createContext,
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

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<CartCatalogEntry[]>([]);
  const [products, setProducts] = useState<PublishedProductCard[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setError(null);
    fetch("/api/catalog/published")
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !data?.ok) {
          setClientCatalogSnapshot([]);
          setEntries([]);
          setProducts([]);
          setError(data?.error ?? "Katalog trenutno ni na voljo.");
          setReady(true);
          return;
        }
        const nextEntries = (data.entries ?? []) as CartCatalogEntry[];
        setClientCatalogSnapshot(nextEntries);
        setEntries(nextEntries);
        setProducts((data.products ?? []) as PublishedProductCard[]);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setClientCatalogSnapshot([]);
        setEntries([]);
        setProducts([]);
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
      entries,
      products,
      refresh: () => setTick((n) => n + 1),
    }),
    [ready, error, entries, products]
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
