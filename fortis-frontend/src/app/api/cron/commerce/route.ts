import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { processPushOutbox } from "@/lib/commerce/admin-push";
import { processEmailOutbox } from "@/lib/commerce/email";
import { releaseStaleReservations } from "@/lib/commerce/inventory";
import { reconcileProcessingPayments } from "@/lib/commerce/processing-reconcile";
import {
  processStockAlertJobs,
  reconcileStockAlerts,
} from "@/lib/commerce/stock-alerts";
import { getServiceSupabase } from "@/lib/supabase/admin";
import {
  productSlugsForVariantIds,
  safeRevalidateStorefrontStock,
} from "@/lib/catalog/revalidate-catalog";

export const runtime = "nodejs";
export const maxDuration = 60;

const CRON_LEASE_TTL_SECONDS = 120;

/**
 * Scheduled reconciliation:
 * - Stripe processing holds (ask Stripe before any release; never on provider error)
 * - stale inventory reservations (may restock variants → stock alert jobs)
 * - stock alert job queue + reconcile scan
 * - email outbox retries (incl. back-in-stock + merchant order alerts)
 * - admin push outbox retries (recovery; happy-path drain uses Next.js after()
 *   right after payment enqueue — see scheduleCommerceOutboxDrain)
 *
 * Runs every 15 minutes on Vercel Pro (see vercel.json).
 * Protect with CRON_SECRET via Authorization: Bearer only (never query string).
 * Local: curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/commerce
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.includes("...")) {
    return NextResponse.json(
      { error: "CRON_SECRET ni nastavljen." },
      { status: 503 }
    );
  }

  const auth = request.headers.get("authorization");
  const ok = auth === `Bearer ${secret}`;

  if (!ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase ni na voljo." }, { status: 503 });
  }

  const owner = `cron:${randomUUID()}`;
  const { data: acquired, error: leaseError } = await supabase.rpc(
    "try_acquire_commerce_cron_lease",
    {
      p_owner: owner,
      p_ttl_seconds: CRON_LEASE_TTL_SECONDS,
    }
  );

  if (leaseError) {
    console.error("commerce cron lease", leaseError.message);
    return NextResponse.json(
      { error: "Cron lease ni na voljo." },
      { status: 503 }
    );
  }

  if (!acquired) {
    return NextResponse.json({ ok: true, skipped: true, reason: "overlap" });
  }

  try {
    // Ask Stripe first for async holds — never let TTL alone free processing stock.
    const processing = await reconcileProcessingPayments(supabase, 25);
    const staleRelease = await releaseStaleReservations(supabase, 100);
    const released = staleRelease.released;
    if (released > 0) {
      const slugs = await productSlugsForVariantIds(staleRelease.variantIds);
      safeRevalidateStorefrontStock(slugs);
    }
    const reconcile = await reconcileStockAlerts(supabase, 50);
    const stockAlerts = await processStockAlertJobs(supabase, 20);
    const email = await processEmailOutbox(supabase, 30);
    const push = await processPushOutbox(supabase, 40);

    return NextResponse.json({
      ok: true,
      processingReconcile: processing,
      releasedReservations: released,
      stockAlertReconcile: reconcile,
      stockAlertJobs: stockAlerts,
      email,
      push,
    });
  } finally {
    const { error: releaseError } = await supabase.rpc(
      "release_commerce_cron_lease",
      { p_owner: owner }
    );
    if (releaseError) {
      console.error("commerce cron lease release", releaseError.message);
    }
  }
}

export async function POST(request: Request) {
  return GET(request);
}
