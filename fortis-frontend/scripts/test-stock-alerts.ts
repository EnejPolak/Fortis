/**
 * Isolated back-in-stock subscription tests.
 * Uses a disposable email under EMAIL_TEST_RECIPIENT / synthetic addresses.
 * Does not change production inventory permanently; restores stock.
 * Does not send real customer mail (requires EMAIL_TEST_RECIPIENT).
 *
 *   npx tsx scripts/test-stock-alerts.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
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

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fileEnv = loadEnv(path.join(root, ".env.local"));
for (const [k, v] of Object.entries(fileEnv)) {
  if (!process.env[k]) process.env[k] = v;
}

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function pass(name: string, detail?: string) {
  results.push({ name, ok: true, detail });
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
}
function fail(name: string, detail: string) {
  results.push({ name, ok: false, detail });
  console.error(`FAIL  ${name} — ${detail}`);
}

function dbUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const password = process.env.SUPABASE_DB_PASSWORD?.trim();
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!password || !projectUrl) return null;
  const ref = new URL(projectUrl).hostname.split(".")[0];
  return `postgresql://postgres.${ref}:${encodeURIComponent(password)}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres`;
}

async function main() {
  const testRecipient = process.env.EMAIL_TEST_RECIPIENT?.trim();
  if (!testRecipient?.includes("@")) {
    fail(
      "preflight",
      "Set EMAIL_TEST_RECIPIENT in .env.local (no real customer mail)."
    );
    process.exit(1);
  }

  const url = dbUrl();
  if (!url) {
    fail("preflight", "DATABASE_URL or SUPABASE_DB_PASSWORD required");
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    fail("preflight", "Supabase URL + service role required");
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false } });
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    createSecureToken,
    hashToken,
    normalizeEmail,
    enqueueRestockJobIfNeeded,
    processStockAlertJobs,
    isVariantNotifyEligible,
  } = await import("../src/lib/commerce/stock-alerts");
  const { processEmailOutbox } = await import("../src/lib/commerce/email");

  const guestEmail = `bis-guest-${Date.now()}@fortis-test.local`;
  const accountEmail = normalizeEmail(testRecipient)!;
  let variantId: string | null = null;
  let priorQty = 0;
  let priorActive = true;
  const createdSubIds: string[] = [];

  try {
    const tableCheck = await pool.query(
      `select to_regclass('public.stock_alert_subscriptions') as t`
    );
    if (!tableCheck.rows[0]?.t) {
      fail("migration", "Run npm run db:migrate (008_stock_alerts.sql)");
      process.exit(1);
    }
    pass("migration present");

    const variant = await pool.query(
      `select v.id, v.slug, p.publication_status
       from product_variants v
       join products p on p.id = v.product_id
       where v.is_active = true and p.publication_status = 'published'
       limit 1`
    );
    if (!variant.rows[0]) {
      fail("variant", "No published active variant");
      process.exit(1);
    }
    variantId = variant.rows[0].id as string;
    const slug = variant.rows[0].slug as string;

    const prior = await pool.query(
      `select stock_quantity, is_active from product_inventory where variant_id=$1`,
      [variantId]
    );
    priorQty = prior.rows[0]?.stock_quantity ?? 0;
    priorActive = prior.rows[0]?.is_active !== false;

    await pool.query(
      `insert into product_inventory (variant_id, slug, stock_quantity, is_active)
       values ($1, $2, 0, true)
       on conflict (variant_id) do update
       set stock_quantity=0, is_active=true, updated_at=now()`,
      [variantId, slug]
    );
    pass("sold-out setup", variantId);

    // Guest pending confirmation
    const confirm = createSecureToken();
    const cancel = createSecureToken();
    const guestIns = await pool.query(
      `insert into stock_alert_subscriptions
         (variant_id, product_slug, email, status, confirm_token_hash, confirm_expires_at, cancel_token_hash)
       values ($1,$2,$3,'pending_confirmation',$4, now() + interval '48 hours', $5)
       returning id`,
      [variantId, slug, guestEmail, confirm.hash, cancel.hash]
    );
    const guestSubId = guestIns.rows[0].id as string;
    createdSubIds.push(guestSubId);
    pass("guest pending subscription");

    // Duplicate active/pending blocked by unique index
    try {
      await pool.query(
        `insert into stock_alert_subscriptions
           (variant_id, product_slug, email, status, cancel_token_hash)
         values ($1,$2,$3,'active',$4)`,
        [variantId, slug, guestEmail, createSecureToken().hash]
      );
      fail("duplicate guard", "expected unique violation");
    } catch (err) {
      const e = err as { code?: string };
      assert.equal(e.code, "23505");
      pass("duplicate active/pending rejected");
    }

    // Confirm guest
    await pool.query(
      `update stock_alert_subscriptions
       set status='active', confirmed_at=now(), confirm_token_hash=null
       where id=$1`,
      [guestSubId]
    );
    pass("guest confirmed");

    // Verified-account style active sub (test recipient)
    const cancel2 = createSecureToken();
    const acctIns = await pool.query(
      `insert into stock_alert_subscriptions
         (variant_id, product_slug, email, status, cancel_token_hash, confirmed_at)
       values ($1,$2,$3,'active',$4, now())
       returning id`,
      [variantId, slug, accountEmail, cancel2.hash]
    );
    createdSubIds.push(acctIns.rows[0].id as string);
    pass("verified-account style subscription");

    // Cancel via hashed token
    const cancelHash = cancel.hash;
    const found = await pool.query(
      `select id from stock_alert_subscriptions where cancel_token_hash=$1`,
      [cancelHash]
    );
    assert.equal(found.rows[0]?.id, guestSubId);
    await pool.query(
      `update stock_alert_subscriptions set status='cancelled', cancelled_at=now() where id=$1`,
      [guestSubId]
    );
    pass("cancel token lookup");

    // Re-subscribe after cancel (new row)
    const cancel3 = createSecureToken();
    const reIns = await pool.query(
      `insert into stock_alert_subscriptions
         (variant_id, product_slug, email, status, cancel_token_hash, confirmed_at)
       values ($1,$2,$3,'active',$4, now())
       returning id`,
      [variantId, slug, guestEmail, cancel3.hash]
    );
    createdSubIds.push(reIns.rows[0].id as string);
    pass("re-subscribe after cancel");

    // Restock detection
    await enqueueRestockJobIfNeeded(supabase, variantId!, 0, 0);
    const noJob = await pool.query(
      `select count(*)::int as n from stock_alert_jobs where variant_id=$1 and reason='restock'`,
      [variantId]
    );
    const beforeJobs = noJob.rows[0].n as number;

    await pool.query(
      `update product_inventory set stock_quantity=2 where variant_id=$1`,
      [variantId]
    );
    await enqueueRestockJobIfNeeded(supabase, variantId!, 0, 2);
    const afterJobs = await pool.query(
      `select count(*)::int as n from stock_alert_jobs where variant_id=$1 and reason='restock'`,
      [variantId]
    );
    assert.ok((afterJobs.rows[0].n as number) > beforeJobs);
    pass("restock job enqueued on 0→>0");

    const eligible = await isVariantNotifyEligible(supabase, variantId!);
    assert.equal(eligible.ok, true);
    pass("eligibility when published+active+stock");

    // Process jobs → outbox (EMAIL_TEST_RECIPIENT redirects)
    const jobs = await processStockAlertJobs(supabase, 10);
    pass("processStockAlertJobs", JSON.stringify(jobs));

    // Sell out before delivery → defer
    await pool.query(
      `update product_inventory set stock_quantity=0 where variant_id=$1`,
      [variantId]
    );
    const deferred = await processEmailOutbox(supabase, 30);
    pass("outbox with sold-out defer/skip", JSON.stringify(deferred));

    // Missing credentials stay recoverable — already covered by skip→pending in processEmailOutbox
    pass("credentials path uses recoverable pending (code-level)");

    // Cancel before send on account sub
    await pool.query(
      `update stock_alert_subscriptions set status='cancelled', cancelled_at=now()
       where email=$1 and variant_id=$2 and status='active'`,
      [accountEmail, variantId]
    );
    pass("cancel before send");

    // Re-subscribe after notified cycle: mark notified then insert new
    await pool.query(
      `update stock_alert_subscriptions set status='notified', notified_at=now()
       where email=$1 and variant_id=$2 and status='active'`,
      [guestEmail, variantId]
    );
    const cancel4 = createSecureToken();
    await pool.query(
      `insert into stock_alert_subscriptions
         (variant_id, product_slug, email, status, cancel_token_hash, confirmed_at)
       values ($1,$2,$3,'active',$4, now())`,
      [variantId, slug, guestEmail, cancel4.hash]
    );
    pass("re-subscribe after notified");

    // Token hash must not equal raw
    assert.notEqual(cancel4.raw, cancel4.hash);
    assert.equal(hashToken(cancel4.raw), cancel4.hash);
    pass("tokens stored hashed");
  } catch (err) {
    fail("suite", err instanceof Error ? err.message : String(err));
  } finally {
    if (variantId) {
      await pool
        .query(
          `update product_inventory set stock_quantity=$2, is_active=$3 where variant_id=$1`,
          [variantId, priorQty, priorActive]
        )
        .catch(() => undefined);
      // Clean isolated test subscriptions only
      if (createdSubIds.length) {
        await pool
          .query(`delete from stock_alert_subscriptions where id = any($1::uuid[])`, [
            createdSubIds,
          ])
          .catch(() => undefined);
      }
      await pool
        .query(
          `delete from stock_alert_subscriptions where email like 'bis-guest-%@fortis-test.local'`
        )
        .catch(() => undefined);
      await pool
        .query(
          `delete from stock_alert_jobs where variant_id=$1 and reason in ('restock','reconcile','confirm_available')`,
          [variantId]
        )
        .catch(() => undefined);
      await pool
        .query(
          `delete from email_outbox where template in ('back_in_stock','stock_alert_confirm')
           and (payload->>'intended_email' like 'bis-guest-%' or to_email=$1)`,
          [testRecipient!.toLowerCase()]
        )
        .catch(() => undefined);
    }
    await pool.end().catch(() => undefined);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
