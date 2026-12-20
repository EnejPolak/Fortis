import {
  PerfumesBrands,
  type PerfumesBrandCard,
} from "@/components/perfumesbrands/PerfumesBrands";
import { HOMEPAGE_BRAND_SHOWCASES } from "@/data/homepage-brand-showcases";
import { TRAIL_LOGO_URLS } from "@/data/trail-logos";
import { listBrands, CatalogUnavailableError } from "@/lib/catalog/db";
import { buildKolekcijaBrandHref } from "@/lib/kolekcija-filter";

export async function HomepageBrandShowcases() {
  let activeBySlug = new Map<string, { name: string; slug: string }>();

  try {
    const brands = await listBrands({ activeOnly: true });
    activeBySlug = new Map(
      brands.map((b) => [b.slug, { name: b.name, slug: b.slug }])
    );
  } catch (err) {
    if (!(err instanceof CatalogUnavailableError)) throw err;
  }

  const cards: PerfumesBrandCard[] = HOMEPAGE_BRAND_SHOWCASES.map((card) => {
    const brand = activeBySlug.get(card.brandSlug);
    return {
      ...card,
      titleText: brand?.name ?? card.titleText,
      collectionHref: brand ? buildKolekcijaBrandHref(brand.slug) : null,
    };
  });

  return <PerfumesBrands cards={cards} trailLogos={[...TRAIL_LOGO_URLS]} />;
}
