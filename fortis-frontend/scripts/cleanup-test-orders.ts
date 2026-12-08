/**
 * Classify and optionally delete Stripe TEST checkout orders from Supabase.
 *
 * Identification: Stripe Checkout Session / PaymentIntent `livemode === false`
 * retrieved with a TEST secret key. Never classifies by email, amount, date,
 * payment status, or ID prefix alone.
 *
 * Usage:
 *   npx tsx scripts/cleanup-test-orders.ts           # dry-run (default)
 *   npx tsx scripts/cleanup-test-orders.ts --execute # backup + cleanup
 *
 * Backup is written under ../.fortis-private/ (gitignored sibling), never logged with secrets.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { stripeKeyMode } from "../src/stripe";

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

const EXECUTE = process.argv.includes("--execute");

type OrderRow = {
  id: string;
  order_number: string;
  payment_status: string;
  fulfillment_status: string;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  reservation_expires_at: string | null;
  total_cents: number;
  currency: string;
  created_at: string;
};

type Class =
  | { kind: "test"; evidence: string }
  | { kind: "live"; evidence: string }
  | { kind: "ambiguous"; evidence: string };

type RelatedCounts = {
  order_items: number;
  inventory_reservations_active: number;
  inventory_reservations_all: number;
  stock_movements: number;
  checkout_idempotency_keys: number;
  email_outbox: number;
  push_outbox: number;
};

function redactOrder(o: OrderRow) {
  return {
    id: o.id,
    order_number: o.order_number,
    payment_status: o.payment_status,
    fulfillment_status: o.fulfillment_status,
    has_checkout_session: Boolean(o.stripe_checkout_session_id),
    has_payment_intent: Boolean(o.stripe_payment_intent_id),
    total_cents: o.total_cents,
    currency: o.currency,
    created_at: o.created_at,
  };
}

async function classifyWithStripe(
  stripe: Stripe,
  order: OrderRow
): Promise<Class> {
  const sessionId = order.stripe_checkout_session_id?.trim() || null;
  const piId = order.stripe_payment_intent_id?.trim() || null;

  if (!sessionId && !piId) {
    return {
      kind: "ambiguous",
      evidence: "no_stripe_ids",
    };
  }

  if (sessionId) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.livemode === false) {
        return {
          kind: "test",
          evidence: `checkout_session.livemode=false (${session.status ?? "unknown"})`,
        };
      }
      if (session.livemode === true) {
        return {
          kind: "live",
          evidence: "checkout_session.livemode=true",
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Resource missing on TEST key may mean deleted test object OR live object.
      if (/No such checkout.session/i.test(msg) || /resource_missing/i.test(msg)) {
        // Fall through to PI if present
      } else {
        return { kind: "ambiguous", evidence: `session_retrieve_error` };
      }
    }
  }

  if (piId) {
    try {
      const pi = await stripe.paymentIntents.retrieve(piId);
      if (pi.livemode === false) {
        return {
          kind: "test",
          evidence: `payment_intent.livemode=false (${pi.status})`,
        };
      }
      if (pi.livemode === true) {
        return { kind: "live", evidence: "payment_intent.livemode=true" };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/No such payment_intent/i.test(msg) || /resource_missing/i.test(msg)) {
        return {
          kind: "ambiguous",
          evidence: "stripe_ids_not_found_on_test_key",
        };
      }
      return { kind: "ambiguous", evidence: "pi_retrieve_error" };
    }
  }

  return {
    kind: "ambiguous",
    evidence: "stripe_ids_not_found_on_test_key",
  };
}

async function relatedCounts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  orderId: string
): Promise<RelatedCounts> {
  const [
    items,
    resAll,
    resActive,
    moves,
    idem,
    email,
    push,
  ] = await Promise.all([
    admin
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId),
    admin
      .from("inventory_reservations")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId),
    admin
      .from("inventory_reservations")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId)
      .eq("status", "active"),
    admin
      .from("stock_movements")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId),
    admin
      .from("checkout_idempotency_keys")
      .select("key", { count: "exact", head: true })
      .eq("order_id", orderId),
    admin
      .from("email_outbox")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId),
    admin
      .from("push_outbox")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId),
  ]);

  return {
    order_items: items.count ?? 0,
    inventory_reservations_all: resAll.count ?? 0,
    inventory_reservations_active: resActive.count ?? 0,
    stock_movements: moves.count ?? 0,
    checkout_idempotency_keys: idem.count ?? 0,
    email_outbox: email.count ?? 0,
    push_outbox: push.count ?? 0,
  };
}

async function main() {
  const mode = stripeKeyMode(process.env.STRIPE_SECRET_KEY);
  if (mode !== "test") {
    console.error(
      `Refusing: STRIPE_SECRET_KEY must be sk_test_* (got mode=${mode}).`
    );
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    console.error("Missing Supabase URL or service role key.");
    process.exit(1);
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!.trim(), {
    apiVersion: "2026-11-18.endive",
  });
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: orders, error } = await admin
    .from("orders")
    .select(
      "id, order_number, payment_status, fulfillment_status, stripe_checkout_session_id, stripe_payment_intent_id, reservation_expires_at, total_cents, currency, created_at"
    )
    .order("created_at", { ascending: true });

  if (error) {
    console.error("orders query failed:", error.message);
    process.exit(1);
  }

  const rows = (orders ?? []) as OrderRow[];
  console.log(`\nOrders in DB: ${rows.length}`);
  console.log(`Stripe key mode: test`);
  console.log(`Mode: ${EXECUTE ? "EXECUTE" : "DRY-RUN"}\n`);

  // Inventory snapshot (variant_id → stock_quantity) for verification
  const { data: invBefore } = await admin
    .from("product_inventory")
    .select("variant_id, stock_quantity");
  const invMapBefore = new Map<string, number>();
  for (const row of invBefore ?? []) {
    invMapBefore.set(row.variant_id, row.stock_quantity);
  }

  const liveOrderIdsBefore = rows.map((o) => o.id);

  type Classified = {
    order: OrderRow;
    classification: Class;
    related: RelatedCounts;
  };

  const classified: Classified[] = [];
  for (const order of rows) {
    const classification = await classifyWithStripe(stripe, order);
    const related = await relatedCounts(admin, order.id);
    classified.push({ order, classification, related });
  }

  const tests = classified.filter((c) => c.classification.kind === "test");
  const lives = classified.filter((c) => c.classification.kind === "live");
  const ambiguous = classified.filter(
    (c) => c.classification.kind === "ambiguous"
  );

  console.log("=== LIVE (must not delete) ===");
  if (!lives.length) console.log("(none confirmed live via Stripe)");
  for (const c of lives) {
    console.log(
      `- ${c.order.order_number}  status=${c.order.payment_status}/${c.order.fulfillment_status}  ${c.classification.evidence}`
    );
  }

  console.log("\n=== AMBIGUOUS (leave untouched) ===");
  if (!ambiguous.length) console.log("(none)");
  for (const c of ambiguous) {
    console.log(
      `- ${c.order.order_number}  status=${c.order.payment_status}/${c.order.fulfillment_status}  evidence=${c.classification.evidence}`
    );
  }

  console.log("\n=== TEST candidates (Stripe livemode=false) ===");
  if (!tests.length) console.log("(none)");
  for (const c of tests) {
    console.log(
      `- ${c.order.order_number}  ${c.order.payment_status}/${c.order.fulfillment_status}  ${c.classification.evidence}`
    );
    console.log(
      `    items=${c.related.order_items} active_res=${c.related.inventory_reservations_active} res_all=${c.related.inventory_reservations_all} moves=${c.related.stock_movements} idem=${c.related.checkout_idempotency_keys} email=${c.related.email_outbox} push=${c.related.push_outbox}`
    );
  }

  // Paid test checkouts reduced physical/available stock via commit — do not restock.
  const committedTest = tests.filter(
    (c) => c.order.payment_status === "paid"
  );
  const activeResTest = tests.filter(
    (c) => c.related.inventory_reservations_active > 0
  );

  console.log("\n=== Summary ===");
  console.log(`live_confirmed: ${lives.length}`);
  console.log(`ambiguous_preserved: ${ambiguous.length}`);
  console.log(`test_candidates: ${tests.length}`);
  console.log(
    `test_with_active_reservations: ${activeResTest.length} (will release once)`
  );
  console.log(
    `test_paid_or_committed_stock: ${committedTest.length} (NO auto-restock; report only)`
  );

  if (lives.some((c) => tests.some((t) => t.order.id === c.order.id))) {
    console.error("FATAL: overlap between live and test sets");
    process.exit(1);
  }

  if (!EXECUTE) {
    console.log(
      "\nDry-run complete. Re-run with --execute only if the TEST set looks correct."
    );
    return;
  }

  if (tests.length === 0) {
    console.log("Nothing to delete.");
    return;
  }

  // Backup outside repo / public storage
  const privateDir = path.resolve(root, "..", ".fortis-private");
  fs.mkdirSync(privateDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(
    privateDir,
    `test-orders-backup-${stamp}.json`
  );

  const backupPayload = {
    created_at: new Date().toISOString(),
    stripe_key_mode: "test",
    note: "Recoverable backup of verified Stripe TEST orders before deletion. May contain PII — keep private.",
    orders: [] as unknown[],
  };

  for (const c of tests) {
    const id = c.order.id;
    const [
      fullOrder,
      items,
      reservations,
      movements,
      idemKeys,
      emails,
      pushes,
    ] = await Promise.all([
      admin.from("orders").select("*").eq("id", id).maybeSingle(),
      admin.from("order_items").select("*").eq("order_id", id),
      admin.from("inventory_reservations").select("*").eq("order_id", id),
      admin.from("stock_movements").select("*").eq("order_id", id),
      admin.from("checkout_idempotency_keys").select("*").eq("order_id", id),
      admin.from("email_outbox").select("*").eq("order_id", id),
      admin.from("push_outbox").select("*").eq("order_id", id),
    ]);
    backupPayload.orders.push({
      classification: c.classification,
      related_counts: c.related,
      order: fullOrder.data,
      order_items: items.data ?? [],
      inventory_reservations: reservations.data ?? [],
      stock_movements: movements.data ?? [],
      checkout_idempotency_keys: idemKeys.data ?? [],
      email_outbox: emails.data ?? [],
      push_outbox: pushes.data ?? [],
    });
  }

  fs.writeFileSync(backupPath, JSON.stringify(backupPayload, null, 2), {
    mode: 0o600,
  });
  console.log(`\nBackup written: ${backupPath}`);

  // Expire open TEST checkout sessions + release active reservations
  for (const c of tests) {
    const sessionId = c.order.stripe_checkout_session_id?.trim();
    if (sessionId && c.order.payment_status === "pending") {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (
          session.livemode === false &&
          (session.status === "open" || session.status === "incomplete")
        ) {
          await stripe.checkout.sessions.expire(sessionId);
          console.log(`Expired test session for ${c.order.order_number}`);
        }
      } catch {
        console.log(
          `Skip expire for ${c.order.order_number} (session not open/missing)`
        );
      }
    }

    if (c.related.inventory_reservations_active > 0) {
      const { error: relErr } = await admin.rpc(
        "release_reservations_for_order",
        {
          p_order_id: c.order.id,
          p_reason: "test_order_cleanup",
        }
      );
      if (relErr) {
        console.error(
          `Reservation release failed for ${c.order.order_number}:`,
          relErr.message
        );
        process.exit(1);
      }
      console.log(`Released active reservations for ${c.order.order_number}`);
    }
  }

  // Skip pending outbox jobs so workers cannot send; preserve rows for dedupe.
  // processed_stripe_events are left intact (webhook idempotency / audit).
  const testIds = tests.map((c) => c.order.id);
  await admin
    .from("email_outbox")
    .update({ status: "skipped" })
    .in("order_id", testIds)
    .in("status", ["pending", "failed"]);
  await admin
    .from("push_outbox")
    .update({ status: "skipped" })
    .in("order_id", testIds)
    .in("status", ["pending", "failed"]);

  // Delete exclusively owned dependents then orders (FK: cascade on items/res/idem;
  // stock_movements order_id SET NULL — delete movements that only belong to these orders)
  for (const c of tests) {
    const id = c.order.id;
    // Remove stock_movements tied to this order (SET NULL would leave orphans;
    // these are test-only audit rows for this order)
    await admin.from("stock_movements").delete().eq("order_id", id);
    // Detach email/push so FK set-null is explicit; keep dedupe_key rows
    await admin.from("email_outbox").update({ order_id: null }).eq("order_id", id);
    await admin.from("push_outbox").update({ order_id: null }).eq("order_id", id);

    const { error: delErr } = await admin.from("orders").delete().eq("id", id);
    if (delErr) {
      console.error(`Delete failed ${c.order.order_number}:`, delErr.message);
      process.exit(1);
    }
    console.log(`Deleted order ${c.order.order_number}`);
  }

  // Verification
  const { data: ordersAfter } = await admin
    .from("orders")
    .select("id, order_number")
    .order("created_at", { ascending: true });
  const afterIds = new Set((ordersAfter ?? []).map((o) => o.id));

  const liveStillPresent = lives.every((c) => afterIds.has(c.order.id));
  const ambiguousStillPresent = ambiguous.every((c) => afterIds.has(c.order.id));
  const testsGone = tests.every((c) => !afterIds.has(c.order.id));

  const { data: invAfter } = await admin
    .from("product_inventory")
    .select("variant_id, stock_quantity");
  const invDelta: Array<{ variant_id: string; before: number; after: number }> =
    [];
  for (const row of invAfter ?? []) {
    const before = invMapBefore.get(row.variant_id) ?? 0;
    if (before !== row.stock_quantity) {
      invDelta.push({
        variant_id: row.variant_id,
        before,
        after: row.stock_quantity,
      });
    }
  }

  console.log("\n=== Verification ===");
  console.log(`orders_before: ${liveOrderIdsBefore.length}`);
  console.log(`orders_after: ${(ordersAfter ?? []).length}`);
  console.log(`live_unchanged: ${liveStillPresent}`);
  console.log(`ambiguous_preserved: ${ambiguousStillPresent}`);
  console.log(`tests_deleted: ${testsGone}`);
  console.log(
    `inventory_deltas: ${invDelta.length ? JSON.stringify(invDelta) : "(none)"}`
  );
  console.log(
    `committed_test_no_restock: ${committedTest.map((c) => c.order.order_number).join(", ") || "(none)"}`
  );
  console.log(`backup: ${backupPath}`);
  console.log(
    "Candidates (redacted):",
    JSON.stringify(tests.map((c) => redactOrder(c.order)))
  );

  if (!liveStillPresent || !ambiguousStillPresent || !testsGone) {
    console.error("Verification failed.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
