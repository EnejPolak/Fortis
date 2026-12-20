import { JsonLd } from "@/components/seo/JsonLd";
import {
  CatalogUnavailableError,
  listPublishedProducts,
} from "@/lib/catalog/db";
import { SITE_NAME } from "@/lib/site-brand";
import { toSeoImageUrl } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

export async function KolekcijaJsonLd() {
  const base = getSiteUrl();
  const collectionUrl = `${base}/kolekcija`;

  let products: Awaited<ReturnType<typeof listPublishedProducts>> = [];
  try {
    products = await listPublishedProducts();
  } catch (err) {
    if (!(err instanceof CatalogUnavailableError)) throw err;
  }

  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${collectionUrl}#collection`,
        url: collectionUrl,
        name: `Kolekcija | ${SITE_NAME}`,
        description:
          "Kolekcija nišnih parfumov v Fortis Niche Atelier v Ljubljani. Prebrskaj znamke in dišave.",
        isPartOf: { "@type": "WebSite", url: base, name: SITE_NAME },
        mainEntity: {
          "@id": `${collectionUrl}#itemlist`,
        },
      },
      {
        "@type": "ItemList",
        "@id": `${collectionUrl}#itemlist`,
        numberOfItems: products.length,
        itemListElement: products.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: `${base}/parfum/${item.slug}`,
          name: item.name,
          item: {
            "@type": "Product",
            name: item.name,
            url: `${base}/parfum/${item.slug}`,
            image: toSeoImageUrl(item.imageSrc),
            brand: { "@type": "Brand", name: item.brandName },
          },
        })),
      },
    ],
  };

  return <JsonLd data={data} />;
}
