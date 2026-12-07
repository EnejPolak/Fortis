import { BRAND_CARD_IMAGES } from "@/data/brand-card-images";

/**
 * Homepage brand showcase cards.
 * `brandSlug` must match `brands.slug` in the catalogue database — never invent URLs from titles.
 */
export type HomepageBrandShowcase = {
  brandSlug: string;
  title: string;
  /** Optional second line (e.g. Barcelona) */
  titleLine2?: string;
  /** Plain brand name for accessible link labels */
  titleText: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
  showMarquee?: boolean;
};

export const HOMEPAGE_BRAND_SHOWCASES: HomepageBrandShowcase[] = [
  {
    brandSlug: "kinetic-parfums-barcelona",
    title: "Kinetic Parfumes",
    titleLine2: "Barcelona",
    titleText: "Kinetic Parfumes Barcelona",
    description: "Sodobna parfumerija z izrazitim značajem.",
    imageSrc: BRAND_CARD_IMAGES.kinetic,
    imageAlt: "Kinetic Parfumes Barcelona",
    showMarquee: true,
  },
  {
    brandSlug: "headspace",
    title: "HEADSPACE",
    titleText: "Headspace",
    description: "Čista prisotnost. Čist prostor.",
    imageSrc: BRAND_CARD_IMAGES.headspace,
    imageAlt: "Headspace",
  },
  {
    brandSlug: "meo-fusciuni",
    title: "Meo Fusciuni",
    titleText: "Meo Fusciuni",
    description: "Umetnost v steklenički. Tišina, ki govori.",
    imageSrc: BRAND_CARD_IMAGES.meo,
    imageAlt: "Meo Fusciuni",
  },
  {
    brandSlug: "baruti",
    title: "Baruti",
    titleText: "Baruti",
    description: "Za tiste, ki ne iščejo varnega, ampak resničnega.",
    imageSrc: BRAND_CARD_IMAGES.baruti,
    imageAlt: "Baruti",
  },
];
