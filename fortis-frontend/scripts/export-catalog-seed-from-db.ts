/**
 * Export full catalog content from Supabase → scripts/data/catalog-seed.json
 * (brands, products, variants, families, images). Used for re-seed without TS content.
 *
 *   npx tsx scripts/export-catalog-seed-from-db.ts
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

const root = path.join(__dirname, "..");
const env = { ...loadEnv(path.join(root, ".env.local")), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) {
  console.error("Missing Supabase env");
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const { data: brands, error: bErr } = await supabase
    .from("brands")
    .select("*")
    .order("sort_order");
  if (bErr) throw bErr;

  const { data: products, error: pErr } = await supabase
    .from("products")
    .select(
      `*, product_scent_families ( family_slug ), product_variants ( * ), product_images ( * )`
    )
    .order("sort_order");
  if (pErr) throw pErr;

  const outDir = path.join(root, "scripts/data");
  fs.mkdirSync(outDir, { recursive: true });
  const payload = {
    exportedAt: new Date().toISOString(),
    brands: brands ?? [],
    products: products ?? [],
  };
  fs.writeFileSync(
    path.join(outDir, "catalog-seed.json"),
    JSON.stringify(payload, null, 2) + "\n"
  );

  // Keep prices snapshot in sync
  const prices: Record<string, number> = {};
  for (const p of products ?? []) {
    for (const v of p.product_variants ?? []) {
      if (v?.id && v.unit_cents > 0) prices[v.id] = v.unit_cents;
    }
  }
  fs.writeFileSync(
    path.join(outDir, "variant-prices.json"),
    JSON.stringify(prices, null, 2) + "\n"
  );

  console.log(
    JSON.stringify(
      {
        brands: brands?.length ?? 0,
        products: products?.length ?? 0,
        variants: Object.keys(prices).length,
        wrote: ["scripts/data/catalog-seed.json", "scripts/data/variant-prices.json"],
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
