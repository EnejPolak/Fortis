import { JsonLd } from "@/components/seo/JsonLd";
import { ATELIER_MAPS_URL } from "@/lib/commerce/atelier";
import { SITE_NAME } from "@/lib/site-brand";
import { getSiteUrl } from "@/lib/site";

export function ContactJsonLd() {
  const base = getSiteUrl();
  const url = `${base}/contact`;

  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ContactPage",
        "@id": `${url}#contact`,
        url,
        name: `Kontakt | ${SITE_NAME}`,
        description: `Kontakt ${SITE_NAME} – nišna parfumerija v Ljubljani.`,
        isPartOf: { "@type": "WebSite", url: base, name: SITE_NAME },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Domov", item: base },
          { "@type": "ListItem", position: 2, name: "Kontakt", item: url },
        ],
      },
      {
        "@type": "LocalBusiness",
        "@id": `${base}/#store`,
        name: SITE_NAME,
        url: base,
        address: {
          "@type": "PostalAddress",
          streetAddress: "Poljanska cesta 7",
          addressLocality: "Ljubljana",
          postalCode: "1000",
          addressCountry: "SI",
        },
        ...(ATELIER_MAPS_URL ? { hasMap: ATELIER_MAPS_URL } : {}),
      },
    ],
  };

  return <JsonLd data={data} />;
}
