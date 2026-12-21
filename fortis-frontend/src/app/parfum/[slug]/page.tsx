import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Footer } from "@/components/footer/Footer";
import { ParfumJsonLd } from "@/components/seo/ParfumJsonLd";
import { RelatedProducts } from "@/components/seo/RelatedProducts";
import { ParfumDetail } from "@/components/parfumdetail/ParfumDetail";
import { ParfumDetailFromQuery } from "@/components/parfumdetail/ParfumDetailFromQuery";
import {
  getProductBySlug,
  listPublishedProducts,
  catalogHasRows,
  CatalogUnavailableError,
} from "@/lib/catalog/db";
import {
  getCachedScentShortlistSlugs,
  relatedCandidatesFromCatalog,
} from "@/lib/catalog/related-cache";
import { getSellableProductAsync } from "@/lib/commerce/catalog";
import { getStockByVariantIds } from "@/lib/commerce/stock";
import { productDocumentTitle, toMetaDescription, toSeoImageUrl } from "@/lib/seo";

type Props = {
  params: Promise<{ slug: string }>;
};

/** Public catalog HTML is ISR; stock is request-fresh and never stored in a shared cache. */
export const revalidate = 3600;
export const dynamicParams = true;

const PARFUM_DESC_FALLBACK =
  "Podrobnosti parfuma v Fortis Niche Atelier, nišna parfumerija v Ljubljani.";

export async function generateStaticParams() {
  try {
    if (!(await catalogHasRows())) return [];
    const products = await listPublishedProducts();
    return products.map((p) => ({ slug: p.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    return { title: "Ni najdeno", robots: { index: false, follow: false } };
  }

  const description = toMetaDescription(
    product.shortDescription || product.description,
    PARFUM_DESC_FALLBACK
  );
  const title = productDocumentTitle(product.name, product.brandName);
  const imageUrl = toSeoImageUrl(product.imageSrc);
  const imageAlt = product.alt || `${product.name} – ${product.brandName}`;

  return {
    title: { absolute: title },
    description,
    openGraph: {
      type: "website",
      locale: "sl_SI",
      url: `/parfum/${slug}`,
      title,
      description,
      images: [
        {
          url: imageUrl,
          alt: imageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
    // Variant / tracking query params canonicalize to the product URL.
    alternates: {
      canonical: `/parfum/${slug}`,
    },
  };
}

export default async function ParfumPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const sellable = await getSellableProductAsync(slug);
  const activeVariants = product.variants.filter((v) => v.isActive);
  const initialStock = activeVariants.length
    ? await getStockByVariantIds(activeVariants.map((v) => v.id))
    : {};

  const offers = activeVariants.map((v) => ({
    volumeLabel: v.volumeLabel,
    unitCents: v.unitCents,
    sku: v.sku,
    stock: initialStock[v.id] ?? 0,
  }));

  let relatedItems: ReturnType<typeof relatedCandidatesFromCatalog> = [];
  try {
    const catalog = await listPublishedProducts();
    const shortlistSlugs = await getCachedScentShortlistSlugs(product.slug);
    const relatedVariantIds = shortlistSlugs.flatMap((relatedSlug) => {
      const related = catalog.find((item) => item.slug === relatedSlug);
      return related
        ? related.variants
            .filter((v) => v.isActive && v.unitCents > 0)
            .map((v) => v.id)
        : [];
    });
    const relatedStock =
      relatedVariantIds.length > 0
        ? await getStockByVariantIds(relatedVariantIds)
        : {};
    relatedItems = relatedCandidatesFromCatalog(
      product,
      catalog,
      shortlistSlugs,
      relatedStock
    );
  } catch (err) {
    if (err instanceof CatalogUnavailableError) throw err;
    relatedItems = [];
  }

  const notes =
    product.notesTop || product.notesHeart || product.notesBase
      ? [
          product.notesTop ? `Top notes:\n${product.notesTop}` : "",
          product.notesHeart ? `Heart notes:\n${product.notesHeart}` : "",
          product.notesBase ? `Base notes:\n${product.notesBase}` : "",
        ]
          .filter(Boolean)
          .join("\n\n")
      : product.notes;

  return (
    <>
      <ParfumJsonLd
        slug={slug}
        name={product.name}
        description={product.description || product.shortDescription}
        imageSrc={product.imageSrc}
        brand={product.brandName}
        brandSlug={product.brandSlug}
        metaLine1={product.metaVolume}
        metaLine2={product.metaConcentration}
        offers={offers}
      />
      <nav className="parfum-seo-breadcrumbs" aria-label="Navigacijska pot">
        <Link href="/" prefetch={false}>
          Domov
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href="/kolekcija" prefetch={false}>
          Kolekcija
        </Link>
        {product.brandSlug ? (
          <>
            <span aria-hidden="true"> / </span>
            <Link
              href={`/znamka/${encodeURIComponent(product.brandSlug)}`}
              prefetch={false}
            >
              {product.brandName}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true"> / </span>
        <span>{product.name}</span>
      </nav>
      <Suspense
        fallback={
          <ParfumDetail
            slug={slug}
            imageSrc={product.imageSrc}
            name={product.name}
            brand={product.brandName}
            metaLine1={product.metaVolume}
            metaLine2={product.metaConcentration}
            description={product.description}
            notes={notes}
            ingredients={product.ingredients}
            sellableProduct={sellable}
            initialStock={initialStock}
          />
        }
      >
        <ParfumDetailFromQuery
          slug={slug}
          imageSrc={product.imageSrc}
          name={product.name}
          brand={product.brandName}
          metaLine1={product.metaVolume}
          metaLine2={product.metaConcentration}
          description={product.description}
          notes={notes}
          ingredients={product.ingredients}
          sellableProduct={sellable}
          initialStock={initialStock}
        />
      </Suspense>
      <RelatedProducts items={relatedItems} />
      <Footer />
    </>
  );
}
