import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { buildVariantId, normalizeVolumeKey, slugifyCatalogLabel } from "@/lib/catalog/slug";
import { composeNotesField } from "@/lib/catalog/notes";
import { SCENT_FAMILY_SLUGS } from "@/data/scent-families";
import { getProductById } from "@/lib/catalog/db";
import { HOMEPAGE_BESTSELLERS_MAX } from "@/lib/catalog/homepage-bestsellers";
import { parseEurToCents } from "@/lib/catalog/money-input";

export { parseEurToCents };

const familyEnum = z.enum(SCENT_FAMILY_SLUGS);

export const productUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  expectedUpdatedAt: z.string().optional(),
  brandId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Neveljaven slug."),
  shortDescription: z.string().max(500).optional().default(""),
  description: z.string().max(20000).optional().default(""),
  notesTop: z.string().max(5000).optional().default(""),
  notesHeart: z.string().max(5000).optional().default(""),
  notesBase: z.string().max(5000).optional().default(""),
  notesUnstructured: z.string().max(10000).optional().default(""),
  ingredients: z.string().max(20000).optional().default(""),
  metaVolume: z.string().trim().min(1).max(40).default("100 ml"),
  metaConcentration: z.string().trim().max(80).default("Eau de Parfum"),
  imageSrc: z.string().max(1000).optional().default(""),
  imageAlt: z.string().max(300).optional().default(""),
  imageClassName: z.string().max(120).nullable().optional(),
  families: z.array(familyEnum).max(7).default([]),
  publicationStatus: z.enum(["draft", "published", "archived"]),
  isFeatured: z.boolean().default(false),
  featuredRank: z.number().int().min(0).max(9999).default(0),
  isHomepageBestseller: z.boolean().default(false),
  homepageBestsellerRank: z.number().int().min(0).max(9999).default(0),
  sortOrder: z.number().int().min(0).max(99999).default(0),
  variants: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        volumeLabel: z.string().trim().min(1).max(40),
        concentration: z.string().max(80).optional().default(""),
        sku: z.string().trim().max(80).nullable().optional(),
        unitCents: z.number().int().positive(),
        isActive: z.boolean().default(true),
        sortOrder: z.number().int().min(0).default(0),
      })
    )
    .max(20)
    .default([]),
});

export type ProductUpsertInput = z.infer<typeof productUpsertSchema>;

export function validatePublishRequirements(input: ProductUpsertInput): string[] {
  const errors: string[] = [];
  if (input.publicationStatus !== "published") return errors;
  if (!input.name.trim()) errors.push("Ime je obvezno za objavo.");
  if (!input.slug.trim()) errors.push("Slug je obvezen za objavo.");
  if (!input.brandId) errors.push("Znamka je obvezna za objavo.");
  if (!input.imageSrc.trim()) {
    errors.push("Glavna slika je obvezna za objavo.");
  }
  const activePriced = input.variants.filter((v) => v.isActive && v.unitCents > 0);
  if (!activePriced.length) {
    errors.push("Za objavo potrebujete vsaj en aktiven variant z veljavno ceno.");
  }
  return errors;
}

export function revalidateCatalogPaths(slug?: string, brandSlug?: string) {
  revalidatePath("/");
  revalidatePath("/kolekcija");
  revalidatePath("/sitemap.xml");
  revalidatePath("/robots.txt");
  revalidatePath("/api/catalog/published");
  if (slug) revalidatePath(`/parfum/${slug}`);
  if (brandSlug) revalidatePath(`/znamka/${brandSlug}`);
  revalidatePath("/admin/izdelki");
  revalidatePath("/admin/znamke");
}

export async function upsertProduct(input: ProductUpsertInput) {
  const supabase = getServiceSupabase();
  if (!supabase) throw new Error("Supabase ni na voljo.");

  const publishErrors = validatePublishRequirements(input);
  if (publishErrors.length) {
    return { ok: false as const, error: publishErrors.join(" "), status: 400 };
  }

  const notes = composeNotesField({
    top: input.notesTop,
    heart: input.notesHeart,
    base: input.notesBase,
    unstructured: input.notesUnstructured,
  });

  const now = new Date().toISOString();

  if (input.id && input.expectedUpdatedAt) {
    const current = await getProductById(input.id);
    if (!current) return { ok: false as const, error: "Izdelek ne obstaja.", status: 404 };
    if (current.updatedAt !== input.expectedUpdatedAt) {
      return {
        ok: false as const,
        error:
          "Izdelek je medtem spremenil drug skrbnik. Osvežite stran in poskusite znova.",
        status: 409,
      };
    }
  }

  // Slug uniqueness
  const { data: slugHit } = await supabase
    .from("products")
    .select("id")
    .eq("slug", input.slug)
    .maybeSingle();
  if (slugHit && slugHit.id !== input.id) {
    return { ok: false as const, error: "Ta slug je že zaseden.", status: 409 };
  }

  let productId = input.id;

  const productPayload = {
    brand_id: input.brandId,
    slug: input.slug,
    name: input.name,
    alt: input.imageAlt || input.name,
    short_description: input.shortDescription,
    description: input.description,
    notes,
    notes_top: input.notesTop,
    notes_heart: input.notesHeart,
    notes_base: input.notesBase,
    ingredients: input.ingredients,
    meta_volume: input.metaVolume,
    meta_concentration: input.metaConcentration,
    image_src: input.imageSrc,
    image_alt: input.imageAlt || input.name,
    image_class_name: input.imageClassName ?? null,
    publication_status: input.publicationStatus,
    is_featured: input.isFeatured,
    featured_rank: input.featuredRank,
    is_homepage_bestseller: input.isHomepageBestseller,
    homepage_bestseller_rank: input.homepageBestsellerRank,
    sort_order: input.sortOrder,
    updated_at: now,
    admin_revised_at: now,
  };

  if (productId) {
    const { error } = await supabase
      .from("products")
      .update(productPayload)
      .eq("id", productId);
    if (error) return { ok: false as const, error: error.message, status: 500 };
  } else {
    const { data, error } = await supabase
      .from("products")
      .insert(productPayload)
      .select("id")
      .single();
    if (error) return { ok: false as const, error: error.message, status: 500 };
    productId = data.id;
  }

  // Families replace
  await supabase.from("product_scent_families").delete().eq("product_id", productId);
  if (input.families.length) {
    const { error } = await supabase.from("product_scent_families").insert(
      input.families.map((family_slug) => ({
        product_id: productId,
        family_slug,
      }))
    );
    if (error) return { ok: false as const, error: error.message, status: 500 };
  }

  // Variants upsert — never touch inventory stock
  const keepIds: string[] = [];
  for (const [index, v] of input.variants.entries()) {
    const variantId = v.id?.includes(":")
      ? v.id
      : buildVariantId(input.slug, v.volumeLabel);
    keepIds.push(variantId);

    if (v.sku) {
      const { data: skuHit } = await supabase
        .from("product_variants")
        .select("id")
        .eq("sku", v.sku)
        .maybeSingle();
      if (skuHit && skuHit.id !== variantId) {
        return {
          ok: false as const,
          error: `SKU ${v.sku} je že v uporabi.`,
          status: 409,
        };
      }
    }

    const { data: existing } = await supabase
      .from("product_variants")
      .select("id")
      .eq("id", variantId)
      .maybeSingle();

    const variantPayload = {
      id: variantId,
      product_id: productId,
      slug: input.slug,
      volume_label: v.volumeLabel,
      volume_key: normalizeVolumeKey(v.volumeLabel),
      concentration: v.concentration || input.metaConcentration,
      sku: v.sku?.trim() || null,
      unit_cents: v.unitCents,
      currency: "eur",
      is_active: v.isActive,
      sort_order: v.sortOrder ?? index,
      updated_at: now,
      admin_revised_at: now,
    };

    if (existing) {
      const { error } = await supabase
        .from("product_variants")
        .update(variantPayload)
        .eq("id", variantId);
      if (error) return { ok: false as const, error: error.message, status: 500 };
    } else {
      const { error } = await supabase.from("product_variants").insert(variantPayload);
      if (error) return { ok: false as const, error: error.message, status: 500 };
      // Create inventory row at 0 without overriding if somehow exists
      await supabase.from("product_inventory").upsert(
        {
          variant_id: variantId,
          slug: input.slug,
          stock_quantity: 0,
          is_active: v.isActive,
          currency: "eur",
        },
        { onConflict: "variant_id", ignoreDuplicates: true }
      );
    }

    // Sync inventory is_active with variant; never reset stock/unit_cents
    await supabase
      .from("product_inventory")
      .update({ is_active: v.isActive, slug: input.slug })
      .eq("variant_id", variantId);
  }

  // Soft-deactivate removed variants (do not hard-delete if orders may reference)
  const { data: allVariants } = await supabase
    .from("product_variants")
    .select("id")
    .eq("product_id", productId);
  for (const row of allVariants ?? []) {
    if (!keepIds.includes(row.id)) {
      await supabase
        .from("product_variants")
        .update({ is_active: false, updated_at: now, admin_revised_at: now })
        .eq("id", row.id);
      await supabase
        .from("product_inventory")
        .update({ is_active: false })
        .eq("variant_id", row.id);
    }
  }

  // Ensure primary image association for public path uploads
  if (input.imageSrc) {
    const { data: images } = await supabase
      .from("product_images")
      .select("id, public_url, is_primary")
      .eq("product_id", productId)
      .order("sort_order");
    const primary = (images ?? []).find((i) => i.is_primary) ?? images?.[0];
    if (!primary) {
      await supabase.from("product_images").insert({
        product_id: productId,
        storage_path: input.imageSrc,
        public_url: input.imageSrc,
        alt_text: input.imageAlt || input.name,
        sort_order: 0,
        is_primary: true,
      });
    } else if (primary.public_url !== input.imageSrc) {
      await supabase
        .from("product_images")
        .update({
          public_url: input.imageSrc,
          storage_path: input.imageSrc,
          alt_text: input.imageAlt || input.name,
        })
        .eq("id", primary.id);
    }
  }

  // Publication / activation can make waitlisted variants eligible — queue jobs.
  if (input.publicationStatus === "published") {
    const { enqueueStockAlertJob } = await import(
      "@/lib/commerce/stock-alerts"
    );
    const day = new Date().toISOString().slice(0, 10);
    for (const variantId of keepIds) {
      await enqueueStockAlertJob(
        supabase,
        variantId,
        "reconcile",
        `publish:${variantId}:${day}`
      );
    }
  }

  const product = await getProductById(productId!);
  revalidateCatalogPaths(input.slug, product?.brandSlug);
  return { ok: true as const, product };
}

export const brandUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional(),
  displayName: z.string().trim().min(1).max(120),
  description: z.string().max(5000).optional().default(""),
  logoPath: z.string().max(1000).nullable().optional(),
  sortOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

/**
 * Replace the manual homepage bestsellers list (scrollable carousel, max 24).
 * Order of productIds becomes homepage_bestseller_rank (0..n).
 */
export async function replaceHomepageBestsellers(productIds: string[]) {
  const supabase = getServiceSupabase();
  if (!supabase) throw new Error("Supabase ni na voljo.");

  const uniqueIds = [...new Set(productIds.filter(Boolean))];
  if (uniqueIds.length > HOMEPAGE_BESTSELLERS_MAX) {
    return {
      ok: false as const,
      error: `Na domači strani je lahko največ ${HOMEPAGE_BESTSELLERS_MAX} parfumov.`,
      status: 400,
    };
  }

  if (uniqueIds.length) {
    const { data: rows, error } = await supabase
      .from("products")
      .select("id, publication_status")
      .in("id", uniqueIds);
    if (error) {
      return { ok: false as const, error: error.message, status: 500 };
    }
    const found = new Set((rows ?? []).map((r) => r.id));
    for (const id of uniqueIds) {
      if (!found.has(id)) {
        return { ok: false as const, error: "Izdelek ne obstaja.", status: 404 };
      }
    }
  }

  const now = new Date().toISOString();

  const { error: clearError } = await supabase
    .from("products")
    .update({
      is_homepage_bestseller: false,
      homepage_bestseller_rank: 0,
      updated_at: now,
    })
    .eq("is_homepage_bestseller", true);
  if (clearError) {
    return { ok: false as const, error: clearError.message, status: 500 };
  }

  for (const [index, id] of uniqueIds.entries()) {
    const { error } = await supabase
      .from("products")
      .update({
        is_homepage_bestseller: true,
        homepage_bestseller_rank: index,
        updated_at: now,
      })
      .eq("id", id);
    if (error) {
      return { ok: false as const, error: error.message, status: 500 };
    }
  }

  revalidateCatalogPaths();
  return { ok: true as const, productIds: uniqueIds };
}

export async function upsertBrand(input: z.infer<typeof brandUpsertSchema>) {
  const supabase = getServiceSupabase();
  if (!supabase) throw new Error("Supabase ni na voljo.");
  const now = new Date().toISOString();
  const slug = input.slug?.trim() || slugifyCatalogLabel(input.name);

  const payload = {
    name: input.name,
    slug,
    display_name: input.displayName,
    description: input.description ?? "",
    logo_path: input.logoPath ?? null,
    sort_order: input.sortOrder,
    is_active: input.isActive,
    updated_at: now,
    admin_revised_at: now,
  };

  if (input.id) {
    const { error } = await supabase.from("brands").update(payload).eq("id", input.id);
    if (error) return { ok: false as const, error: error.message, status: 500 };
    revalidateCatalogPaths(undefined, slug);
    return { ok: true as const, id: input.id };
  }

  const { data, error } = await supabase.from("brands").insert(payload).select("id").single();
  if (error) return { ok: false as const, error: error.message, status: 500 };
  revalidateCatalogPaths(undefined, slug);
  return { ok: true as const, id: data.id };
}
