import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ParfumJsonLd } from "@/components/seo/ParfumJsonLd";
import { ParfumDetail } from "@/components/parfumdetail/ParfumDetail";
import {
  catalogHasRows,
  getProductBySlug,
  listPublishedProducts,
  CatalogUnavailableError,
} from "@/lib/catalog/db";
import { getSellableProductAsync } from "@/lib/commerce/catalog";
import { getStockByVariantIds } from "@/lib/commerce/stock";
import { toMetaDescription } from "@/lib/seo";
import { centsToEur } from "@/lib/commerce/money";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ variant?: string }>;
};

/** Stock must be request-fresh — not baked at build time. */
export const dynamic = "force-dynamic";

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
  try {
    const product = await getProductBySlug(slug);
    if (!product) {
      return { title: "Ni najdeno", robots: { index: false, follow: false } };
    }

    const description = toMetaDescription(
      product.description,
      PARFUM_DESC_FALLBACK
    );
    const ogTitle = `${product.name} · ${product.brandName}`;

    return {
      title: product.name,
      description,
      openGraph: {
        type: "website",
        locale: "sl_SI",
        url: `/parfum/${slug}`,
        title: ogTitle,
        description,
        images: [
          {
            url: product.imageSrc,
            alt: `${product.name} – ${product.brandName}`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: ogTitle,
        description,
        images: [product.imageSrc],
      },
      alternates: {
        canonical: `/parfum/${slug}`,
      },
    };
  } catch (err) {
    if (err instanceof CatalogUnavailableError) {
      return { title: "Katalog ni na voljo", robots: { index: false, follow: false } };
    }
    throw err;
  }
}

export default async function ParfumPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { variant: variantParam } = await searchParams;
  let product;
  try {
    product = await getProductBySlug(slug);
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
  if (!product) notFound();

  const sellable = await getSellableProductAsync(slug);
  const initialStock = sellable?.variants.length
    ? await getStockByVariantIds(sellable.variants.map((v) => v.id))
    : {};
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
        description={product.description}
        imageSrc={product.imageSrc}
        brand={product.brandName}
        metaLine1={product.metaVolume}
        metaLine2={product.metaConcentration}
        priceEur={
          product.priceCentsMin != null ? centsToEur(product.priceCentsMin) : null
        }
      />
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
        initialVariantId={variantParam?.trim() || null}
        initialStock={initialStock}
      />
    </>
  );
}
