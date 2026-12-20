import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_NAME } from "@/lib/site-brand";
import { toSeoImageUrl } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

export type ParfumOfferInput = {
  volumeLabel: string;
  unitCents: number;
  sku?: string | null;
  stock: number;
};

type Props = {
  slug: string;
  name: string;
  description: string;
  imageSrc: string;
  brand: string;
  brandSlug?: string;
  metaLine1: string;
  metaLine2: string;
  /** Offers from active sellable variants — prices/stock from server. */
  offers: ParfumOfferInput[];
};

function plainDescription(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 5000);
}

function availabilityUrl(inStock: boolean): string {
  return inStock
    ? "https://schema.org/InStock"
    : "https://schema.org/OutOfStock";
}

export function ParfumJsonLd({
  slug,
  name,
  description,
  imageSrc,
  brand,
  brandSlug,
  metaLine1,
  metaLine2,
  offers,
}: Props) {
  const base = getSiteUrl();
  const parfumUrl = `${base}/parfum/${encodeURIComponent(slug)}`;
  const desc =
    plainDescription(description) || `${name} – ${brand}, ${SITE_NAME}.`;
  const imageUrl = toSeoImageUrl(imageSrc);

  const priced = offers.filter((o) => Number.isFinite(o.unitCents) && o.unitCents > 0);
  const anyInStock = priced.some((o) => o.stock > 0);
  const prices = priced.map((o) => o.unitCents / 100);

  let offerNode: Record<string, unknown> | Record<string, unknown>[] | undefined;

  if (priced.length === 1) {
    const o = priced[0]!;
    offerNode = {
      "@type": "Offer",
      url: parfumUrl,
      priceCurrency: "EUR",
      price: Number((o.unitCents / 100).toFixed(2)),
      availability: availabilityUrl(o.stock > 0),
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: SITE_NAME, url: base },
      ...(o.sku?.trim() ? { sku: o.sku.trim() } : {}),
    };
  } else if (priced.length > 1) {
    offerNode = {
      "@type": "AggregateOffer",
      url: parfumUrl,
      priceCurrency: "EUR",
      lowPrice: Number(Math.min(...prices).toFixed(2)),
      highPrice: Number(Math.max(...prices).toFixed(2)),
      offerCount: priced.length,
      availability: availabilityUrl(anyInStock),
      seller: { "@type": "Organization", name: SITE_NAME, url: base },
      offers: priced.map((o) => ({
        "@type": "Offer",
        url: parfumUrl,
        priceCurrency: "EUR",
        price: Number((o.unitCents / 100).toFixed(2)),
        availability: availabilityUrl(o.stock > 0),
        itemCondition: "https://schema.org/NewCondition",
        name: o.volumeLabel,
        ...(o.sku?.trim() ? { sku: o.sku.trim() } : {}),
      })),
    };
  }

  const brandPage =
    brandSlug?.trim() != null && brandSlug.trim() !== ""
      ? `${base}/znamka/${encodeURIComponent(brandSlug.trim())}`
      : null;

  const breadcrumbs = [
    { "@type": "ListItem", position: 1, name: "Domov", item: base },
    {
      "@type": "ListItem",
      position: 2,
      name: "Kolekcija",
      item: `${base}/kolekcija`,
    },
  ];
  if (brandPage) {
    breadcrumbs.push({
      "@type": "ListItem",
      position: 3,
      name: brand,
      item: brandPage,
    });
    breadcrumbs.push({
      "@type": "ListItem",
      position: 4,
      name,
      item: parfumUrl,
    });
  } else {
    breadcrumbs.push({
      "@type": "ListItem",
      position: 3,
      name,
      item: parfumUrl,
    });
  }

  const additionalProperty = [
    metaLine1?.trim()
      ? { "@type": "PropertyValue", name: "Volumen", value: metaLine1.trim() }
      : null,
    metaLine2?.trim()
      ? { "@type": "PropertyValue", name: "Tip", value: metaLine2.trim() }
      : null,
  ].filter(Boolean);

  const product: Record<string, unknown> = {
    "@type": "Product",
    "@id": `${parfumUrl}#product`,
    name,
    description: desc,
    image: [imageUrl],
    url: parfumUrl,
    brand: { "@type": "Brand", name: brand },
    category: "Parfum",
    ...(additionalProperty.length ? { additionalProperty } : {}),
    ...(offerNode ? { offers: offerNode } : {}),
  };

  // Only attach SKU when a single genuine inventory SKU exists.
  const uniqueSkus = [
    ...new Set(
      priced.map((o) => o.sku?.trim()).filter((s): s is string => Boolean(s))
    ),
  ];
  if (uniqueSkus.length === 1) {
    product.sku = uniqueSkus[0];
  }

  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${parfumUrl}#breadcrumb`,
        itemListElement: breadcrumbs,
      },
      product,
    ],
  };

  return <JsonLd data={data} />;
}
