import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getVariantByIdFromDb } from "@/lib/catalog/db";
import {
  enqueueTransactionalEmail,
  type BackInStockEmailContext,
} from "@/lib/commerce/email";
import { getSiteUrl, toAbsoluteUrl } from "@/lib/site";

export type StockAlertStatus =
  | "pending_confirmation"
  | "active"
  | "notified"
  | "cancelled";

const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
const GENERIC_OK =
  "Če je e-pošta veljavna, boste prejeli potrditev ali obvestilo o zalogi.";

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  // Practical RFC-inspired check (not full RFC 5322)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function createSecureToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function genericSubscribeMessage(): string {
  return GENERIC_OK;
}

/** Available units for sale (authoritative): product_inventory.stock_quantity. */
export async function getAvailableStock(
  supabase: SupabaseClient,
  variantId: string
): Promise<{ available: number; isActive: boolean; exists: boolean }> {
  const { data } = await supabase
    .from("product_inventory")
    .select("stock_quantity, is_active")
    .eq("variant_id", variantId)
    .maybeSingle();
  if (!data) return { available: 0, isActive: false, exists: false };
  return {
    available: Math.max(0, data.stock_quantity ?? 0),
    isActive: data.is_active !== false,
    exists: true,
  };
}

export async function isVariantNotifyEligible(
  supabase: SupabaseClient,
  variantId: string
): Promise<{
  ok: boolean;
  productName?: string;
  brand?: string;
  slug?: string;
  volumeLabel?: string;
  imageSrc?: string;
  unitCents?: number;
  available?: number;
}> {
  const mapped = await getVariantByIdFromDb(variantId);
  if (!mapped) return { ok: false };
  const { product, variant } = mapped;
  if (product.publicationStatus !== "published") return { ok: false };
  if (!variant.isActive) return { ok: false };
  const stock = await getAvailableStock(supabase, variantId);
  if (!stock.exists || !stock.isActive || stock.available <= 0) {
    return { ok: false };
  }
  return {
    ok: true,
    productName: product.name,
    brand: product.brandName,
    slug: product.slug,
    volumeLabel: variant.volumeLabel,
    imageSrc: product.imageSrc,
    unitCents: variant.unitCents,
    available: stock.available,
  };
}

export async function isVariantSoldOutForSubscribe(
  supabase: SupabaseClient,
  variantId: string
): Promise<
  | { ok: true; slug: string; name: string; brand: string; volumeLabel: string }
  | { ok: false; error: string }
> {
  const mapped = await getVariantByIdFromDb(variantId);
  if (!mapped) {
    return { ok: false, error: "Različica ni na voljo." };
  }
  const { product, variant } = mapped;
  if (product.publicationStatus !== "published") {
    return { ok: false, error: "Izdelek ni objavljen." };
  }
  if (!variant.isActive) {
    return { ok: false, error: "Različica ni aktivna." };
  }
  const stock = await getAvailableStock(supabase, variantId);
  if (stock.exists && stock.isActive && stock.available > 0) {
    return { ok: false, error: "Izdelek je trenutno na zalogi." };
  }
  return {
    ok: true,
    slug: product.slug,
    name: product.name,
    brand: product.brandName,
    volumeLabel: variant.volumeLabel,
  };
}

export async function enqueueStockAlertJob(
  supabase: SupabaseClient,
  variantId: string,
  reason: "restock" | "reconcile" | "confirm_available",
  dedupeKey: string
): Promise<{ enqueued: boolean }> {
  const { error } = await supabase.from("stock_alert_jobs").insert({
    variant_id: variantId,
    reason,
    dedupe_key: dedupeKey,
    status: "pending",
  });
  if (error) {
    if (error.code === "23505") return { enqueued: false };
    console.error("stock_alert_jobs insert", error.message);
    return { enqueued: false };
  }
  return { enqueued: true };
}

export async function enqueueRestockJobIfNeeded(
  supabase: SupabaseClient,
  variantId: string,
  previousAvailable: number,
  nextAvailable: number
): Promise<void> {
  if (!(previousAvailable <= 0 && nextAvailable > 0)) return;
  const hour = new Date().toISOString().slice(0, 13);
  await enqueueStockAlertJob(
    supabase,
    variantId,
    "restock",
    `restock:${variantId}:${hour}`
  );
}

function productUrl(slug: string, variantId: string): string {
  const base = `${getSiteUrl()}/parfum/${encodeURIComponent(slug)}`;
  return `${base}?variant=${encodeURIComponent(variantId)}`;
}

function buildBackInStockHtml(ctx: BackInStockEmailContext): string {
  const name = escapeHtml(ctx.productName);
  const brand = escapeHtml(ctx.brand);
  const volume = escapeHtml(ctx.volumeLabel);
  const price = escapeHtml(ctx.priceLabel);
  const img = escapeHtml(ctx.imageUrl);
  const viewUrl = escapeHtml(ctx.productUrl);
  const cancelUrl = escapeHtml(ctx.cancelUrl);
  return `
    <div style="font-family:Georgia,serif;color:#111;max-width:560px;margin:0 auto;">
      <p style="margin:0 0 1rem;">Parfum <strong>${name}</strong>, ${volume}, je spet na zalogi.</p>
      ${
        img
          ? `<p style="margin:0 0 1rem;"><img src="${img}" alt="${name}" width="240" style="max-width:100%;height:auto;object-fit:contain;"/></p>`
          : ""
      }
      <p style="margin:0 0 0.35rem;color:#555;font-size:14px;">${brand}</p>
      <p style="margin:0 0 0.35rem;font-size:18px;"><strong>${name}</strong></p>
      <p style="margin:0 0 0.35rem;">${volume}</p>
      <p style="margin:0 0 1.25rem;"><strong>${price}</strong></p>
      <p style="margin:0 0 1.5rem;">
        <a href="${viewUrl}" style="display:inline-block;background:#A3A078;color:#101010;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:600;">
          Poglej parfum
        </a>
      </p>
      <p style="margin:0 0 1rem;font-size:13px;color:#555;">
        Zaloga je omejena. Obvestilo ne rezervira izdelka.
      </p>
      <p style="margin:0;font-size:12px;color:#777;">
        <a href="${cancelUrl}" style="color:#777;">Prekličite to obvestilo</a>
      </p>
      <p style="margin:1.25rem 0 0;font-size:12px;color:#777;">FORTIS Niche Atelier</p>
    </div>
  `;
}

function buildConfirmHtml(opts: {
  productName: string;
  volumeLabel: string;
  confirmUrl: string;
}): string {
  const name = escapeHtml(opts.productName);
  const volume = escapeHtml(opts.volumeLabel);
  const url = escapeHtml(opts.confirmUrl);
  return `
    <div style="font-family:Georgia,serif;color:#111;max-width:560px;margin:0 auto;">
      <p>Potrdite naročnino na obvestilo o zalogi za <strong>${name}</strong> (${volume}).</p>
      <p style="margin:1.25rem 0;">
        <a href="${url}" style="display:inline-block;background:#A3A078;color:#101010;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:600;">
          Potrdi e-pošto
        </a>
      </p>
      <p style="font-size:13px;color:#555;">Povezava poteče v 48 urah. Obvestilo ne rezervira izdelka.</p>
      <p style="margin-top:1.25rem;font-size:12px;color:#777;">FORTIS Niche Atelier</p>
    </div>
  `;
}

export async function sendConfirmEmail(
  supabase: SupabaseClient,
  opts: {
    email: string;
    subscriptionId: string;
    productName: string;
    volumeLabel: string;
    confirmRaw: string;
  }
): Promise<void> {
  const confirmUrl = `${getSiteUrl()}/api/stock-alerts/confirm?token=${encodeURIComponent(opts.confirmRaw)}`;
  await enqueueTransactionalEmail(supabase, {
    dedupeKey: `stock_alert_confirm:${opts.subscriptionId}`,
    template: "stock_alert_confirm",
    toEmail: opts.email,
    subject: "Potrdite obvestilo o zalogi — FORTIS",
    html: buildConfirmHtml({
      productName: opts.productName,
      volumeLabel: opts.volumeLabel,
      confirmUrl,
    }),
    payload: {
      subscriptionId: opts.subscriptionId,
      productName: opts.productName,
      volumeLabel: opts.volumeLabel,
    },
  });
}

async function enqueueNotifyForSubscription(
  supabase: SupabaseClient,
  sub: {
    id: string;
    email: string;
    variant_id: string;
    product_slug: string;
    cancel_token_hash: string;
    status: string;
  },
  cancelRawForEmail: string | null,
  eligibility: Awaited<ReturnType<typeof isVariantNotifyEligible>>
): Promise<"enqueued" | "skipped" | "cancelled"> {
  if (sub.status === "cancelled" || sub.status === "notified") {
    return "cancelled";
  }
  if (!eligibility.ok) return "skipped";

  // Need cancel raw token in email — stored only as hash. For notified emails we
  // generate a replacement cancel token pair when enqueueing.
  let cancelRaw = cancelRawForEmail;
  if (!cancelRaw) {
    const pair = createSecureToken();
    cancelRaw = pair.raw;
    await supabase
      .from("stock_alert_subscriptions")
      .update({
        cancel_token_hash: pair.hash,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sub.id)
      .eq("status", "active");
  }

  const dedupeKey = `back_in_stock:${sub.id}`;
  const priceLabel = `${((eligibility.unitCents ?? 0) / 100)
    .toFixed(2)
    .replace(".", ",")} €`;
  const imageUrl = !eligibility.imageSrc
    ? ""
    : eligibility.imageSrc.startsWith("http")
      ? eligibility.imageSrc
      : toAbsoluteUrl(eligibility.imageSrc);
  const ctx: BackInStockEmailContext = {
    productName: eligibility.productName ?? "",
    brand: eligibility.brand ?? "",
    volumeLabel: eligibility.volumeLabel ?? "",
    priceLabel,
    imageUrl,
    productUrl: productUrl(eligibility.slug ?? sub.product_slug, sub.variant_id),
    cancelUrl: `${getSiteUrl()}/api/stock-alerts/cancel?token=${encodeURIComponent(cancelRaw)}`,
  };

  const result = await enqueueTransactionalEmail(supabase, {
    dedupeKey,
    template: "back_in_stock",
    toEmail: sub.email,
    subject: `${eligibility.productName} je spet na zalogi`,
    html: buildBackInStockHtml(ctx),
    payload: {
      subscriptionId: sub.id,
      variantId: sub.variant_id,
      ...ctx,
    },
  });

  if (result.enqueued || result.reason === "duplicate") {
    // Stay `active` until provider accepts send (processEmailOutbox marks notified).
    await supabase
      .from("stock_alert_subscriptions")
      .update({
        outbox_dedupe_key: dedupeKey,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sub.id)
      .eq("status", "active");
    return "enqueued";
  }
  return "skipped";
}

/**
 * Claim and process stock alert jobs. Rechecks eligibility before enqueueing mail.
 */
export async function processStockAlertJobs(
  supabase: SupabaseClient,
  limit = 20
): Promise<{ processed: number; notified: number; deferred: number }> {
  let processed = 0;
  let notified = 0;
  let deferred = 0;

  const { data: jobs } = await supabase
    .from("stock_alert_jobs")
    .select("id, variant_id, attempts, status")
    .in("status", ["pending", "failed"])
    .lte("scheduled_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(limit);

  for (const job of jobs ?? []) {
    const { data: claimed } = await supabase
      .from("stock_alert_jobs")
      .update({
        status: "processing",
        attempts: (job.attempts ?? 0) + 1,
        claimed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id)
      .in("status", ["pending", "failed"])
      .select("id")
      .maybeSingle();

    if (!claimed) continue;
    processed += 1;

    try {
      const eligibility = await isVariantNotifyEligible(supabase, job.variant_id);
      if (!eligibility.ok) {
        await supabase
          .from("stock_alert_jobs")
          .update({
            status: "done",
            completed_at: new Date().toISOString(),
            last_error: "not_eligible",
            updated_at: new Date().toISOString(),
          })
          .eq("id", job.id);
        deferred += 1;
        continue;
      }

      const { data: subs } = await supabase
        .from("stock_alert_subscriptions")
        .select(
          "id, email, variant_id, product_slug, cancel_token_hash, status"
        )
        .eq("variant_id", job.variant_id)
        .eq("status", "active");

      for (const sub of subs ?? []) {
        // Re-check eligibility per send (may sell out mid-loop)
        const live = await isVariantNotifyEligible(supabase, job.variant_id);
        if (!live.ok) {
          deferred += 1;
          break;
        }
        const outcome = await enqueueNotifyForSubscription(
          supabase,
          sub,
          null,
          live
        );
        if (outcome === "enqueued") notified += 1;
        if (outcome === "skipped") deferred += 1;
      }

      await supabase
        .from("stock_alert_jobs")
        .update({
          status: "done",
          completed_at: new Date().toISOString(),
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "job_failed";
      await supabase
        .from("stock_alert_jobs")
        .update({
          status: "failed",
          last_error: message,
          scheduled_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id);
    }
  }

  return { processed, notified, deferred };
}

/** Scan active subscriptions for variants that are now in stock. */
export async function reconcileStockAlerts(
  supabase: SupabaseClient,
  limit = 50
): Promise<{ jobs: number }> {
  const { data: active } = await supabase
    .from("stock_alert_subscriptions")
    .select("variant_id")
    .eq("status", "active")
    .limit(500);

  const variantIds = [...new Set((active ?? []).map((r) => r.variant_id))];
  if (!variantIds.length) return { jobs: 0 };
  let jobs = 0;
  let checked = 0;
  for (const variantId of variantIds) {
    if (checked >= limit) break;
    checked += 1;
    const eligibility = await isVariantNotifyEligible(supabase, variantId);
    if (!eligibility.ok) continue;
    const day = new Date().toISOString().slice(0, 10);
    const result = await enqueueStockAlertJob(
      supabase,
      variantId,
      "reconcile",
      `reconcile:${variantId}:${day}`
    );
    if (result.enqueued) jobs += 1;
  }
  return { jobs };
}

export { CONFIRM_TTL_MS };
