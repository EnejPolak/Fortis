import { JsonLd } from "@/components/seo/JsonLd";
import { ATELIER_MAPS_URL } from "@/lib/commerce/atelier";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site-brand";
import { getSameAsUrls, getSiteUrl } from "@/lib/site";

export function SiteJsonLd() {
  const base = getSiteUrl();
  const orgId = `${base}/#organization`;
  const websiteId = `${base}/#website`;
  const storeId = `${base}/#store`;

  const sameAs = getSameAsUrls();
  if (ATELIER_MAPS_URL) sameAs.push(ATELIER_MAPS_URL);

  const organization: Record<string, unknown> = {
    "@type": "Organization",
    "@id": orgId,
    name: SITE_NAME,
    url: base,
    logo: {
      "@type": "ImageObject",
      url: `${base}/fortis.png`,
      width: 1012,
      height: 680,
    },
    description: SITE_DESCRIPTION,
  };
  if (sameAs.length) organization.sameAs = [...new Set(sameAs)];

  const data = {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: base,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        inLanguage: "sl-SI",
        publisher: { "@id": orgId },
      },
      {
        "@type": ["Store", "LocalBusiness"],
        "@id": storeId,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        url: base,
        image: `${base}/fortis.png`,
        parentOrganization: { "@id": orgId },
        address: {
          "@type": "PostalAddress",
          streetAddress: "Poljanska cesta 7",
          addressLocality: "Ljubljana",
          postalCode: "1000",
          addressCountry: "SI",
        },
        ...(ATELIER_MAPS_URL ? { hasMap: ATELIER_MAPS_URL } : {}),
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          url: `${base}/contact`,
          availableLanguage: ["Slovenian", "English"],
        },
        areaServed: {
          "@type": "Country",
          name: "Slovenia",
        },
        priceRange: "$$",
      },
    ],
  };

  return <JsonLd data={data} />;
}
