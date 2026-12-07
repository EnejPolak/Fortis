import type { ScentFamilySlug } from "./scent-families";

/**
 * Shared view types for collection UI.
 * Product content (descriptions, notes, ingredients, images, prices) lives in Supabase.
 */

export type ParfumDetailData = {
  imageSrc: string;
  name: string;
  metaLine1: string;
  metaLine2: string;
  description: string;
  notes?: string;
  ingredients?: string;
};

export type KolekcijaItem = {
  slug: string;
  imageSrc: string;
  alt: string;
  brand: string;
  /** Canonical `brands.slug` from the catalogue database. */
  brandSlug: string;
  name: string;
  imageClassName?: string;
  families?: ScentFamilySlug[];
};
