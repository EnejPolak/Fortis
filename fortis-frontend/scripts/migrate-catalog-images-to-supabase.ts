/**
 * Upload local public/ catalog (+ brand logo) images to Supabase Storage `catalog`,
 * then rewrite products.image_src / product_images / brands.logo_path to public URLs.
 *
 *   npx tsx scripts/migrate-catalog-images-to-supabase.ts
 *   npx tsx scripts/migrate-catalog-images-to-supabase.ts --dry-run
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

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

function contentTypeFor(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  return "application/octet-stream";
}

function localPublicPath(src: string, root: string): string | null {
  if (!src || src.startsWith("http://") || src.startsWith("https://")) {
    return null;
  }
  const decoded = decodeURIComponent(src.split("?")[0]);
  const rel = decoded.replace(/^\//, "");
  const full = path.join(root, "public", rel);
  return fs.existsSync(full) ? full : null;
}

function storageKeyFromLocal(relOrSrc: string, prefix: string): string {
  const decoded = decodeURIComponent(relOrSrc.replace(/^\//, "").split("?")[0]);
  const safe = decoded.replace(/\\/g, "/").replace(/\s+/g, "-");
  return `${prefix}/${safe}`;
}

const root = path.join(__dirname, "..");
const env = { ...loadEnv(path.join(root, ".env.local")), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const dryRun = process.argv.includes("--dry-run");

if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function uploadLocal(
  localFile: string,
  storagePath: string
): Promise<string> {
  if (dryRun) {
    const { data } = supabase.storage.from("catalog").getPublicUrl(storagePath);
    return data.publicUrl;
  }
  const buf = fs.readFileSync(localFile);
  const { error } = await supabase.storage.from("catalog").upload(storagePath, buf, {
    contentType: contentTypeFor(localFile),
    upsert: true,
  });
  if (error) throw new Error(`${storagePath}: ${error.message}`);
  const { data } = supabase.storage.from("catalog").getPublicUrl(storagePath);
  return data.publicUrl;
}

async function main() {
  const { data: products, error: pErr } = await supabase
    .from("products")
    .select("id, slug, image_src, image_alt, alt")
    .order("sort_order");
  if (pErr) throw pErr;

  const { data: brands, error: bErr } = await supabase
    .from("brands")
    .select("id, slug, name, logo_path")
    .order("sort_order");
  if (bErr) throw bErr;

  let productsUpdated = 0;
  let productsSkipped = 0;
  let productsMissing = 0;
  let brandsUpdated = 0;
  let brandsSkipped = 0;
  const trailMap: Record<string, string> = {};

  for (const product of products ?? []) {
    const src = product.image_src ?? "";
    if (src.startsWith("http://") || src.startsWith("https://")) {
      productsSkipped += 1;
      continue;
    }
    const local = localPublicPath(src, root);
    if (!local) {
      productsMissing += 1;
      console.warn(`missing file for ${product.slug}: ${src}`);
      continue;
    }
    const storagePath = storageKeyFromLocal(src, `products/${product.slug}`);
    const publicUrl = await uploadLocal(local, storagePath);

    if (!dryRun) {
      const { error: upErr } = await supabase
        .from("products")
        .update({
          image_src: publicUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", product.id);
      if (upErr) throw new Error(`product ${product.slug}: ${upErr.message}`);

      const { data: images } = await supabase
        .from("product_images")
        .select("id, is_primary")
        .eq("product_id", product.id)
        .order("sort_order");

      if (!images?.length) {
        const { error: imgErr } = await supabase.from("product_images").insert({
          product_id: product.id,
          storage_path: storagePath,
          public_url: publicUrl,
          alt_text: product.image_alt || product.alt || product.slug,
          sort_order: 0,
          is_primary: true,
        });
        if (imgErr) throw new Error(`image insert ${product.slug}: ${imgErr.message}`);
      } else {
        const primary = images.find((i) => i.is_primary) ?? images[0];
        const { error: imgErr } = await supabase
          .from("product_images")
          .update({
            storage_path: storagePath,
            public_url: publicUrl,
          })
          .eq("id", primary.id);
        if (imgErr) throw new Error(`image update ${product.slug}: ${imgErr.message}`);
      }
    }

    productsUpdated += 1;
    console.log(`${dryRun ? "[dry] " : ""}${product.slug} → ${publicUrl}`);
  }

  for (const brand of brands ?? []) {
    const src = brand.logo_path ?? "";
    if (!src) {
      brandsSkipped += 1;
      continue;
    }
    if (src.startsWith("http://") || src.startsWith("https://")) {
      trailMap[src] = src;
      // Keep trail key by original local basename if already remote
      brandsSkipped += 1;
      continue;
    }
    const local = localPublicPath(src, root);
    if (!local) {
      console.warn(`missing brand logo ${brand.slug}: ${src}`);
      brandsSkipped += 1;
      continue;
    }
    const storagePath = storageKeyFromLocal(src, `brands/${brand.slug}`);
    const publicUrl = await uploadLocal(local, storagePath);
    trailMap[src] = publicUrl;
    trailMap[decodeURIComponent(src)] = publicUrl;

    if (!dryRun) {
      const { error } = await supabase
        .from("brands")
        .update({
          logo_path: publicUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", brand.id);
      if (error) throw new Error(`brand ${brand.slug}: ${error.message}`);
    }
    brandsUpdated += 1;
    console.log(`${dryRun ? "[dry] " : ""}brand ${brand.slug} → ${publicUrl}`);
  }

  // Extra Trail assets used on homepage that may not be brand.logo_path
  const trailExtras = [
    "/Trail/Kinetic.png",
    "/Trail/Baruti.png",
    "/Trail/Bepolar.png",
    "/Trail/Headspace.png",
    "/Trail/Hedonik.png",
    "/Trail/Meo.png",
    "/Trail/Almosthuman.png",
    "/Trail/Spiritica.png",
    "/Trail/FrenchCowboy.png",
    "/Trail/zoologist.png",
    "/Trail/Art%20Brut.png",
    "/Trail/FLORAMARA-LOGO.jpg",
    "/Trail/nuit-vagabonde.png",
  ];

  const trailUrls: string[] = [];
  for (const src of trailExtras) {
    if (trailMap[src] || trailMap[decodeURIComponent(src)]) {
      trailUrls.push(trailMap[src] || trailMap[decodeURIComponent(src)]);
      continue;
    }
    const local = localPublicPath(src, root);
    if (!local) {
      console.warn(`missing trail asset ${src}`);
      continue;
    }
    const storagePath = storageKeyFromLocal(src, "trail");
    const publicUrl = await uploadLocal(local, storagePath);
    trailMap[src] = publicUrl;
    trailUrls.push(publicUrl);
    console.log(`${dryRun ? "[dry] " : ""}trail ${src} → ${publicUrl}`);
  }

  const outFile = path.join(root, "src/data/trail-logos.ts");
  const fileBody = `/** Brand trail images — hosted on Supabase Storage (catalog bucket). */\nexport const TRAIL_LOGO_URLS = ${JSON.stringify(
    trailUrls,
    null,
    2
  )} as const;\n`;
  if (!dryRun) {
    fs.writeFileSync(outFile, fileBody);
  }

  console.log(
    JSON.stringify(
      {
        dryRun,
        productsUpdated,
        productsSkipped,
        productsMissing,
        brandsUpdated,
        brandsSkipped,
        trailUrls: trailUrls.length,
        wrote: dryRun ? null : "src/data/trail-logos.ts",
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
