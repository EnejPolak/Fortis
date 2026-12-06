import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ParfumJsonLd } from "@/components/seo/ParfumJsonLd";
import { RelatedProducts } from "@/components/seo/RelatedProducts";
import { ParfumDetail } from "@/components/parfumdetail/ParfumDetail";
import {
  catalogHasRows,
  getProductBySlug,
  listProducts,
  listPublishedProducts,
  CatalogUnavailableError,
} from "@/lib/catalog/db";
import { getSellableProductAsync } from "@/lib/commerce/catalog";
import { getStockByVariantIds } from "@/lib/commerce/stock";
import { productDocumentTitle, toMetaDescription } from "@/lib/seo";
import { SITE_NAME } from "@/lib/site-brand";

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
      product.shortDescription || product.description,
      PARFUM_DESC_FALLBACK
    );
    const title = productDocumentTitle(product.name, product.brandName);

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
            url: product.imageSrc,
            alt: product.alt || `${product.name} – ${product.brandName}`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: [product.imageSrc],
      },
      // Variant / tracking query params canonicalize to the product URL.
      alternates: {
        canonical: `/parfum/${slug}`,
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

  const anyInStock = offers.some((o) => o.stock > 0);

  let related: Awaited<ReturnType<typeof listProducts>>["items"] = [];
  try {
    const listed = await listProducts({
      publication: "published",
      brandSlug: product.brandSlug,
      limit: 8,
    });
    related = listed.items.filter((item) => item.slug !== product.slug).slice(0, 4);
  } catch {
    related = [];
  }

  // Map list items to CatalogProduct-shaped cards for RelatedProducts
  const relatedProducts = (
    await Promise.all(related.map((item) => getProductBySlug(item.slug)))
  ).filter((p): p is NonNullable<typeof p> => Boolean(p));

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
        <Link href="/">Domov</Link>
        <span aria-hidden="true"> / </span>
        <Link href="/kolekcija">Kolekcija</Link>
        {product.brandSlug ? (
          <>
            <span aria-hidden="true"> / </span>
            <Link href={`/znamka/${encodeURIComponent(product.brandSlug)}`}>
              {product.brandName}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true"> / </span>
        <span>{product.name}</span>
      </nav>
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
      {!anyInStock ? (
        <p className="parfum-stockout-note">
          Ta dišava je trenutno razprodana. Na strani izdelka lahko pustiš
          obvestilo, ko bo spet na voljo.{" "}
          <Link href="/kolekcija">Razišči kolekcijo</Link>
          {product.brandSlug ? (
            <>
              {" "}
              ali{" "}
              <Link href={`/znamka/${encodeURIComponent(product.brandSlug)}`}>
                druge parfume znamke {product.brandName}
              </Link>
            </>
          ) : null}
          .
        </p>
      ) : null}
      <RelatedProducts
        products={relatedProducts}
        heading={
          anyInStock
            ? `Drugi parfumi znamke ${product.brandName}`
            : `Na voljo pri ${product.brandName}`
        }
      />
      <p className="parfum-seo-brand-link">
        <Link href={`/znamka/${encodeURIComponent(product.brandSlug)}`}>
          Vsi parfumi {product.brandName} · {SITE_NAME}
        </Link>
      </p>
    </>
  );
}
