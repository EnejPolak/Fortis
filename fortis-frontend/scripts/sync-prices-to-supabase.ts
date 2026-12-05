/**
 * Sync catalogue prices from scripts/data/variant-prices.json → product_variants.
 * Runtime prices live only in Supabase (and admin edits).
 * Clears product_inventory.unit_cents so catalogue rows are authoritative.
 *
 *   npm run db:sync-prices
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

const pricesPath = path.join(root, "scripts/data/variant-prices.json");
if (!fs.existsSync(pricesPath)) {
  console.error("Missing", pricesPath);
  process.exit(1);
}

const prices = JSON.parse(fs.readFileSync(pricesPath, "utf8")) as Record<
  string,
  number
>;

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  let updated = 0;
  let missing = 0;
  const now = new Date().toISOString();

  for (const [variantId, unitCents] of Object.entries(prices)) {
    if (!Number.isInteger(unitCents) || unitCents <= 0) continue;
    const { data, error } = await supabase
      .from("product_variants")
      .update({ unit_cents: unitCents, updated_at: now })
      .eq("id", variantId)
      .select("id");
    if (error) throw new Error(`${variantId}: ${error.message}`);
    if (!data?.length) {
      missing += 1;
      continue;
    }
    updated += 1;
    await supabase
      .from("product_inventory")
      .update({ unit_cents: null })
      .eq("variant_id", variantId);
  }

  console.log(JSON.stringify({ updated, missing, total: Object.keys(prices).length }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
