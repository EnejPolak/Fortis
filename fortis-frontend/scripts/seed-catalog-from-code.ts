/**
 * Idempotent catalog import from scripts/data/catalog-seed.json.
 * - Inserts missing brands/products/variants/families/images.
 * - Does NOT overwrite rows with admin_revised_at set.
 * - Does NOT touch product_inventory stock, reservations, or unit_cents overrides.
 *
 * Refresh snapshot first:
 *   npx tsx scripts/export-catalog-seed-from-db.ts
 *
 * Usage: npx tsx scripts/seed-catalog-from-code.ts
 */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import {
  loadCatalogSeed,
  listCodeSellableVariants,
} from "../src/lib/catalog/seed-from-code";
import { normalizeVolumeKey, slugifyCatalogLabel } from "../src/lib/catalog/slug";

function loadEnv(file: string) {
  const env: Record<string, string> = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, "utf8").split(/\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    env[t.slice(0, i).trim()] = v;
  }
  return env;
}

const root = path.join(__dirname, "..");
const env = { ...loadEnv(path.join(root, ".env.local")), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const seed = loadCatalogSeed();
  const brandIds = new Map<string, string>();

  let brandsInserted = 0;
  let productsInserted = 0;
  let productsSkipped = 0;
  let variantsInserted = 0;
  let variantsSkipped = 0;

  for (const brand of seed.brands) {
    const { data: existing } = await supabase
      .from("brands")
      .select("id, admin_revised_at")
      .eq("name", brand.name)
      .maybeSingle();

    if (existing) {
      brandIds.set(brand.name, existing.id);
      brandIds.set(brand.id, existing.id);
      continue;
    }

    const { data, error } = await supabase
      .from("brands")
      .insert({
        name: brand.name,
        slug: brand.slug || slugifyCatalogLabel(brand.name),
        display_name: brand.display_name || brand.name.toUpperCase(),
        description: brand.description ?? "",
        logo_path: brand.logo_path ?? null,
        sort_order: brand.sort_order ?? 0,
        is_active: brand.is_active !== false,
      })
      .select("id")
      .single();

    if (error) throw new Error(`brand ${brand.name}: ${error.message}`);
    brandIds.set(brand.name, data.id);
    brandIds.set(brand.id, data.id);
    brandsInserted += 1;
  }

  const brandsById = new Map(seed.brands.map((b) => [b.id, b]));

  for (const product of seed.products) {
    const seedBrand = brandsById.get(product.brand_id);
    const brandId =
      brandIds.get(product.brand_id) ??
      (seedBrand ? brandIds.get(seedBrand.name) : undefined);
    if (!brandId) {
      throw new Error(`Missing brand id for product ${product.slug}`);
    }

    const { data: existing } = await supabase
      .from("products")
      .select("id, admin_revised_at")
      .eq("slug", product.slug)
      .maybeSingle();

    let productId = existing?.id as string | undefined;

    if (!existing) {
      const { data, error } = await supabase
        .from("products")
        .insert({
          brand_id: brandId,
          slug: product.slug,
          name: product.name,
          alt: product.alt || product.name,
          short_description: product.short_description ?? "",
          description: product.description ?? "",
          notes: product.notes ?? "",
          notes_top: product.notes_top ?? "",
          notes_heart: product.notes_heart ?? "",
          notes_base: product.notes_base ?? "",
          ingredients: product.ingredients ?? "",
          meta_volume: product.meta_volume ?? "",
          meta_concentration: product.meta_concentration ?? "",
          image_src: product.image_src ?? "",
          image_alt: product.image_alt || product.alt || product.name,
          image_class_name: product.image_class_name ?? null,
          publication_status: product.publication_status || "published",
          is_featured: Boolean(product.is_featured),
          featured_rank: product.featured_rank ?? 0,
          sort_order: product.sort_order ?? 0,
        })
        .select("id")
        .single();
      if (error) throw new Error(`product ${product.slug}: ${error.message}`);
      productId = data.id;
      productsInserted += 1;

      const families = (product.product_scent_families ?? [])
        .map((f) => f.family_slug)
        .filter(Boolean);
      if (families.length) {
        const { error: famErr } = await supabase
          .from("product_scent_families")
          .insert(
            families.map((family_slug) => ({
              product_id: productId,
              family_slug,
            }))
          );
        if (famErr) throw new Error(`families ${product.slug}: ${famErr.message}`);
      }

      const images = product.product_images?.length
        ? product.product_images
        : product.image_src
          ? [
              {
                storage_path: product.image_src,
                public_url: product.image_src,
                alt_text: product.image_alt || product.alt || product.name,
                sort_order: 0,
                is_primary: true,
              },
            ]
          : [];

      for (const img of images) {
        const { error: imgErr } = await supabase.from("product_images").insert({
          product_id: productId,
          storage_path: img.storage_path,
          public_url: img.public_url ?? img.storage_path,
          alt_text: img.alt_text || product.name,
          sort_order: img.sort_order ?? 0,
          is_primary: Boolean(img.is_primary),
        });
        if (imgErr) throw new Error(`image ${product.slug}: ${imgErr.message}`);
      }
    } else {
      productsSkipped += 1;
      productId = existing.id;
    }

    if (!productId) continue;

    for (const variant of product.product_variants ?? []) {
      if (!variant.id || !(variant.unit_cents > 0)) continue;

      const { data: existingVariant } = await supabase
        .from("product_variants")
        .select("id, admin_revised_at")
        .eq("id", variant.id)
        .maybeSingle();

      if (existingVariant) {
        variantsSkipped += 1;
        continue;
      }

      const volumeLabel = variant.volume_label || product.meta_volume || "100 ml";
      const { error: vErr } = await supabase.from("product_variants").insert({
        id: variant.id,
        product_id: productId,
        slug: product.slug,
        volume_label: volumeLabel,
        volume_key: variant.volume_key || normalizeVolumeKey(volumeLabel),
        concentration:
          variant.concentration || product.meta_concentration || "Eau de Parfum",
        unit_cents: variant.unit_cents,
        currency: variant.currency || "eur",
        is_active: variant.is_active !== false,
        sort_order: variant.sort_order ?? 0,
      });
      if (vErr) throw new Error(`variant ${variant.id}: ${vErr.message}`);
      variantsInserted += 1;

      const { data: inv } = await supabase
        .from("product_inventory")
        .select("variant_id")
        .eq("variant_id", variant.id)
        .maybeSingle();
      if (!inv) {
        const { error: invErr } = await supabase.from("product_inventory").insert({
          variant_id: variant.id,
          slug: product.slug,
          stock_quantity: 0,
          is_active: true,
          currency: "eur",
        });
        if (invErr) {
          console.warn(`inventory create ${variant.id}: ${invErr.message}`);
        }
      }
    }
  }

  const { count: variantCount } = await supabase
    .from("product_variants")
    .select("id", { count: "exact", head: true });

  console.log(
    JSON.stringify(
      {
        brandsInserted,
        productsInserted,
        productsSkipped,
        variantsInserted,
        variantsSkipped,
        variantCount,
        expectedSellable: listCodeSellableVariants().length,
        seedProducts: seed.products.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
