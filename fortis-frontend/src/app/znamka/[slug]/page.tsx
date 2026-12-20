import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Footer } from "@/components/footer/Footer";
import { CatalogImage } from "@/components/catalog/CatalogImage";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  CatalogUnavailableError,
  getBrandBySlug,
  listProducts,
} from "@/lib/catalog/db";
import { brandDocumentTitle, toMetaDescription, toSeoImageUrl } from "@/lib/seo";
import { SITE_NAME } from "@/lib/site-brand";
import { getSiteUrl } from "@/lib/site";

type Props = {
  params: Promise<{ slug: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const brand = await getBrandBySlug(slug);
    if (!brand) {
      return {
        title: "Znamka ni najdena",
        robots: { index: false, follow: false },
      };
    }
    const title = brandDocumentTitle(brand.displayName || brand.name);
    const description = toMetaDescription(
      brand.description,
      `${brand.displayName || brand.name} v ${SITE_NAME} – nišni parfumi v Ljubljani.`
    );
    const imageUrl = brand.logoPath ? toSeoImageUrl(brand.logoPath) : null;
    const imageAlt = brand.displayName || brand.name;
    return {
      title: { absolute: title },
      description,
      alternates: { canonical: `/znamka/${brand.slug}` },
      openGraph: {
        type: "website",
        locale: "sl_SI",
        url: `/znamka/${brand.slug}`,
        title,
        description,
        ...(imageUrl
          ? {
              images: [
                {
                  url: imageUrl,
                  alt: imageAlt,
                },
              ],
            }
          : {}),
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        ...(imageUrl ? { images: [imageUrl] } : {}),
      },
    };
  } catch (err) {
    if (err instanceof CatalogUnavailableError) {
      return {
        title: "Katalog ni na voljo",
        robots: { index: false, follow: false },
      };
    }
    throw err;
  }
}

export default async function BrandPage({ params }: Props) {
  const { slug } = await params;
  let brand;
  try {
    brand = await getBrandBySlug(slug);
  } catch (err) {
    if (err instanceof CatalogUnavailableError) {
      return (
        <main className="shop-page">
          <p className="shop-banner shop-banner--error">{err.message}</p>
        </main>
      );
    }
    throw err;
  }
  if (!brand) notFound();

  const { items } = await listProducts({
    publication: "published",
    brandSlug: brand.slug,
    limit: 100,
  });

  const base = getSiteUrl();
  const pageUrl = `${base}/znamka/${brand.slug}`;
  const display = brand.displayName || brand.name;
  const intro =
    brand.description?.trim() ||
    `${display} v kolekciji ${SITE_NAME}. Oglej si objavljene dišave te znamke.`;

  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Domov", item: base },
          {
            "@type": "ListItem",
            position: 2,
            name: "Kolekcija",
            item: `${base}/kolekcija`,
          },
          { "@type": "ListItem", position: 3, name: display, item: pageUrl },
        ],
      },
      {
        "@type": "CollectionPage",
        "@id": `${pageUrl}#brand`,
        url: pageUrl,
        name: display,
        description: intro.slice(0, 5000),
        isPartOf: { "@type": "WebSite", url: base, name: SITE_NAME },
        about: { "@type": "Brand", name: display },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: items.length,
          itemListElement: items.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            url: `${base}/parfum/${item.slug}`,
            name: item.name,
            item: {
              "@type": "Product",
              name: item.name,
              url: `${base}/parfum/${item.slug}`,
              image: toSeoImageUrl(item.imageSrc),
              brand: { "@type": "Brand", name: item.brand },
            },
          })),
        },
      },
    ],
  };

  return (
    <>
      <JsonLd data={data} />
      <div className="site-content">
        <main className="brand-page">
          <nav className="brand-page-breadcrumbs" aria-label="Navigacijska pot">
            <Link href="/">Domov</Link>
            <span aria-hidden="true"> / </span>
            <Link href="/kolekcija">Kolekcija</Link>
            <span aria-hidden="true"> / </span>
            <span>{display}</span>
          </nav>

          <header className="brand-page-header">
            {brand.logoPath ? (
              <div className="brand-page-logo">
                <CatalogImage
                  src={brand.logoPath}
                  alt=""
                  width={240}
                  height={240}
                  sizes="192px"
                  className="brand-page-logo-img"
                />
              </div>
            ) : null}
            <h1 className="brand-page-title">{display}</h1>
            <p className="brand-page-lead">{intro}</p>
            <p className="brand-page-meta">
              <Link href="/kolekcija">Nazaj na celotno kolekcijo</Link>
            </p>
          </header>

          {items.length === 0 ? (
            <p className="brand-page-empty">
              Za to znamko trenutno ni objavljenih parfumov.
            </p>
          ) : (
            <ul className="brand-page-grid">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/parfum/${encodeURIComponent(item.slug)}`}
                    className="brand-page-card"
                  >
                    <CatalogImage
                      src={item.imageSrc}
                      alt={item.alt || `${item.name} – ${item.brand}`}
                      width={480}
                      height={600}
                      sizes="(max-width: 700px) 90vw, 320px"
                      className="brand-page-card-image"
                    />
                    <span className="brand-page-card-name">{item.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </main>
      </div>
      <Footer />
    </>
  );
}
