import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fetchStockByVariantIds } from "@/lib/commerce/fetch-stock-client";
import { hashedRateLimitKey, rateLimit } from "@/lib/commerce/rate-limit";

const root = path.join(__dirname, "../../..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function testIsrOutageDoesNotCacheCatalogErrors() {
  const parfum = read("src/app/parfum/[slug]/page.tsx");
  const brand = read("src/app/znamka/[slug]/page.tsx");
  const kolekcija = read("src/app/kolekcija/page.tsx");
  const sitemap = read("src/app/sitemap.ts");
  const homepage = read("src/lib/catalog/homepage-bestsellers.ts");

  assert.match(parfum, /export const revalidate = 3600/);
  assert.doesNotMatch(parfum, /Katalog ni na voljo/);
  assert.doesNotMatch(parfum, /shop-banner--error/);
  assert.doesNotMatch(brand, /Katalog ni na voljo/);
  assert.doesNotMatch(brand, /shop-banner--error/);
  assert.doesNotMatch(kolekcija, /loadPublishedCatalogPreview/);
  assert.doesNotMatch(sitemap, /CatalogUnavailableError/);
  assert.doesNotMatch(homepage, /catch \{\s*return \[\];/);
}

function testStockChangingEventsRevalidateStorefront() {
  const webhook = read("src/app/api/webhooks/stripe/route.ts");
  const checkout = read("src/app/api/checkout/create-session/route.ts");
  const cron = read("src/app/api/cron/commerce/route.ts");
  const inventory = read("src/app/api/admin/inventory/route.ts");
  const admin = read("src/lib/catalog/admin-mutations.ts");
  const revalidate = read("src/lib/catalog/revalidate-catalog.ts");

  assert.match(webhook, /safeRevalidateStorefrontStock/);
  assert.match(checkout, /safeRevalidateStorefrontStock/);
  assert.match(cron, /safeRevalidateStorefrontStock/);
  assert.match(inventory, /revalidateStorefrontStock/);
  assert.match(admin, /revalidatePublicCatalog/);
  assert.match(webhook, /productSlugsForOrder/);
  assert.match(cron, /productSlugsForVariantIds/);
  assert.doesNotMatch(
    revalidate.slice(revalidate.indexOf("export function revalidateStorefrontStock")),
    /\/parfum\/\[slug\]/
  );
  assert.match(revalidate, /storefrontStockPaths/);
  assert.match(revalidate, /`\/parfum\/\$\{slug\}`/);
}

function testPublicTrafficDoesNotWriteRateLimitRows() {
  const stock = read("src/app/api/commerce/stock/route.ts");
  const catalog = read("src/app/api/catalog/published/route.ts");
  const checkout = read("src/app/api/checkout/create-session/route.ts");
  const sql = read("supabase/migrations/021_distributed_rate_limit.sql");

  assert.match(stock, /rateLimit\(`stock:/);
  assert.doesNotMatch(stock, /enforceRateLimit/);
  assert.match(catalog, /rateLimit\(`catalog-published:/);
  assert.doesNotMatch(catalog, /enforceRateLimit/);
  assert.match(checkout, /distributed: true/);
  assert.match(sql, /consume_rate_limit/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public, pg_temp/);
  assert.match(sql, /delete from public.rate_limit_buckets/);
  assert.doesNotMatch(sql, /random\(\)/);
  assert.doesNotMatch(sql, /order by reset_at asc/);
  assert.match(sql, /v_rows >= 20000/);
  const rateLimitTs = read("src/lib/commerce/rate-limit.ts");
  assert.match(rateLimitTs, /return consumeDistributedRateLimit/);
  assert.doesNotMatch(rateLimitTs, /distributed \?\? memory/);
  assert.equal(hashedRateLimitKey("checkout", "1.1.1.1").startsWith("checkout:"), true);
}

function testCronIsFrequentLockedAndProcessingSafe() {
  const cron = read("src/app/api/cron/commerce/route.ts");
  const vercel = read("vercel.json");
  const lease = read("supabase/migrations/022_commerce_cron_lease.sql");
  const stale = read("supabase/migrations/012_payment_processing_hold.sql");
  const inventory = read("src/lib/commerce/inventory.ts");

  assert.match(vercel, /\*\/15 \* \* \* \*/);
  assert.match(cron, /try_acquire_commerce_cron_lease/);
  assert.match(cron, /release_commerce_cron_lease/);
  assert.match(cron, /reconcileProcessingPayments/);
  assert.match(lease, /locked_until <= now\(\)/);
  assert.match(stale, /payment_status not in \('paid', 'processing'\)/);
  assert.match(inventory, /if \(!staleVariantIds.length\)/);
}

function testReservationSqlStillSerializesLastItem() {
  const reserveSql = read("supabase/migrations/014_reserve_stock_idempotent.sql");
  assert.match(reserveSql, /for update/);
  assert.match(reserveSql, /INSUFFICIENT_STOCK/);
  assert.match(reserveSql, /stock_quantity = stock_quantity - needed/);
}

function testStockApiNeverPubliclyCachesCredits() {
  const stock = read("src/app/api/commerce/stock/route.ts");
  assert.match(stock, /Cache-Control": "private, no-store"/);
  assert.match(stock, /X-Fortis-Stock-Scope/);
  assert.match(stock, /user\?\.id \|\| checkoutKey/);
}

async function testClientStockCacheIsolation() {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const seenKeys: string[] = [];

  const fakeWindow = {
    sessionStorage: {
      getItem(key: string) {
        return key === "fortis.checkoutIdempotency" ? seenKeys.at(-1) ?? null : null;
      },
    },
    localStorage: {
      getItem() {
        return null;
      },
    },
  };
  (globalThis as { window?: unknown }).window = fakeWindow;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls += 1;
    const headers = new Headers(init?.headers);
    const checkout = headers.get("x-fortis-checkout-key") ?? "";
    const scope = checkout ? "private" : "public";
    const qty = checkout === "guest-a" ? 3 : checkout === "guest-b" ? 1 : 8;
    return new Response(JSON.stringify({ stock: { "sku-1": qty }, mode: "tracked" }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "X-Fortis-Stock-Scope": scope,
      },
    });
  }) as typeof fetch;

  try {
    seenKeys.push("");
    const first = await fetchStockByVariantIds(["sku-1"]);
    const second = await fetchStockByVariantIds(["sku-1"]);
    assert.equal(first.stock["sku-1"], 8);
    assert.equal(second.stock["sku-1"], 8);
    assert.equal(calls, 1, "anonymous public stock may reuse the 12s cache");

    seenKeys.push("guest-a");
    const guestA = await fetchStockByVariantIds(["sku-1"]);
    const guestAAgain = await fetchStockByVariantIds(["sku-1"]);
    assert.equal(guestA.stock["sku-1"], 3);
    assert.equal(guestAAgain.stock["sku-1"], 3);
    assert.equal(calls, 3, "checkout identity must not reuse another shopper cache");

    seenKeys.push("guest-b");
    const guestB = await fetchStockByVariantIds(["sku-1"]);
    assert.equal(guestB.stock["sku-1"], 1);
    assert.equal(calls, 4, "different checkout keys must not share credited stock");
  } finally {
    globalThis.fetch = originalFetch;
    delete (globalThis as { window?: unknown }).window;
  }
}

function testMemoryRateLimitStillCapsAProcess() {
  const key = `phase2-${Date.now()}`;
  assert.equal(rateLimit(key, { limit: 1, windowMs: 60_000 }).ok, true);
  assert.equal(rateLimit(key, { limit: 1, windowMs: 60_000 }).ok, false);
}

async function run() {
  testIsrOutageDoesNotCacheCatalogErrors();
  testStockChangingEventsRevalidateStorefront();
  testPublicTrafficDoesNotWriteRateLimitRows();
  testCronIsFrequentLockedAndProcessingSafe();
  testReservationSqlStillSerializesLastItem();
  testStockApiNeverPubliclyCachesCredits();
  testMemoryRateLimitStillCapsAProcess();
  await testClientStockCacheIsolation();
  console.log("phase2-readiness.test.ts: ok");
}

void run();
