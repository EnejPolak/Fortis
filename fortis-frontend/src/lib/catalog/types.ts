import type { ScentFamilySlug } from "@/data/scent-families";

export type PublicationStatus = "draft" | "published" | "archived";

export type CatalogBrand = {
  id: string;
  name: string;
  slug: string;
  displayName: string;
  description: string;
  logoPath: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
};

export type CatalogVariant = {
  id: string;
  productId: string;
  slug: string;
  volumeLabel: string;
  volumeKey: string;
  concentration: string;
  sku: string | null;
  unitCents: number;
  currency: "eur";
  isActive: boolean;
  sortOrder: number;
};

export type CatalogProductImage = {
  id: string;
  productId: string;
  storagePath: string;
  publicUrl: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
};

export type CatalogProduct = {
  id: string;
  brandId: string;
  brandName: string;
  brandSlug: string;
  brandDisplayName: string;
  brandLogoPath: string | null;
  slug: string;
  name: string;
  alt: string;
  shortDescription: string;
  description: string;
  notes: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  ingredients: string;
  metaVolume: string;
  metaConcentration: string;
  imageSrc: string;
  imageAlt: string;
  imageClassName: string | null;
  publicationStatus: PublicationStatus;
  isFeatured: boolean;
  featuredRank: number;
  isHomepageBestseller: boolean;
  homepageBestsellerRank: number;
  sortOrder: number;
  brandIsActive: boolean;
  families: ScentFamilySlug[];
  variants: CatalogVariant[];
  images: CatalogProductImage[];
  updatedAt: string;
  /** Effective display price range from active variants (catalogue cents). */
  priceCentsMin: number | null;
  priceCentsMax: number | null;
};

export type CatalogListItem = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  brandSlug: string;
  imageSrc: string;
  alt: string;
  imageClassName?: string;
  families: ScentFamilySlug[];
  publicationStatus: PublicationStatus;
  variantCount: number;
  priceCentsMin: number | null;
  priceCentsMax: number | null;
  updatedAt: string;
  isFeatured: boolean;
  featuredRank: number;
  isHomepageBestseller: boolean;
  homepageBestsellerRank: number;
};
