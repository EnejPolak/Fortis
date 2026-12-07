/**
 * Admin Web Push subscriptions and durable push outbox.
 * Authorization always re-checks ADMIN_EMAILS (never profiles.is_admin alone).
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminAllowlist, isEmailAdminAllowlisted } from "@/lib/commerce/admin";
import { formatEurFromCents } from "@/lib/commerce/money";
import type { OrderEmailContext } from "@/lib/commerce/order-confirmation-email";
import { getSiteUrl } from "@/lib/site";

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

const ALLOWED_ENDPOINT_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
  "push.apple.com",
];

export function isWebPushConfigured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return Boolean(
    pub &&
      priv &&
      subject &&
      !pub.includes("...") &&
      !priv.includes("...") &&
      (subject.startsWith("mailto:") || subject.startsWith("https://"))
  );
}

export function getVapidPublicKey(): string | null {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  if (!pub || pub.includes("...")) return null;
  return pub;
}

function vapidDetails():
  | { publicKey: string; privateKey: string; subject: string }
  | null {
  if (!isWebPushConfigured()) return null;
  return {
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
    privateKey: process.env.VAPID_PRIVATE_KEY!.trim(),
    subject: process.env.VAPID_SUBJECT!.trim(),
  };
}

/** Validate a browser PushSubscription JSON payload. */
export function parsePushSubscription(
  raw: unknown
): { ok: true; value: PushSubscriptionInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Manjka naročnina." };
  }
  const obj = raw as Record<string, unknown>;
  const endpoint = typeof obj.endpoint === "string" ? obj.endpoint.trim() : "";
  const keys = obj.keys as Record<string, unknown> | undefined;
  const p256dh = typeof keys?.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = typeof keys?.auth === "string" ? keys.auth.trim() : "";

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, error: "Naročnina je nepopolna." };
  }
  if (endpoint.length > 2048 || p256dh.length > 512 || auth.length > 512) {
    return { ok: false, error: "Naročnina je neveljavna." };
  }

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return { ok: false, error: "Endpoint ni veljaven." };
  }
  if (url.protocol !== "https:") {
    return { ok: false, error: "Endpoint mora biti HTTPS." };
  }
  const host = url.hostname.toLowerCase();
  const allowed = ALLOWED_ENDPOINT_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
  if (!allowed) {
    return { ok: false, error: "Nepodprt push endpoint." };
  }

  return { ok: true, value: { endpoint, keys: { p256dh, auth } } };
}

export function adminOrderTargetPath(orderNumber: string): string {
  return `/admin/narocila/${encodeURIComponent(orderNumber)}`;
}

export function isSafeAdminTargetPath(path: string): boolean {
  if (!path.startsWith("/admin/")) return false;
  if (path.includes("://") || path.includes("\\") || path.includes("..")) {
    return false;
  }
  return /^\/admin\/[a-z0-9/_-]+$/i.test(path);
}

function endpointFingerprint(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 16);
}

export async function upsertAdminPushSubscription(
  supabase: SupabaseClient,
  opts: {
    userId: string;
    email: string;
    subscription: PushSubscriptionInput;
    userAgent?: string | null;
  }
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!isEmailAdminAllowlisted(opts.email)) {
    return { ok: false, error: "Nimate skrbniških pravic." };
  }

  const { data, error } = await supabase
    .from("admin_push_subscriptions")
    .upsert(
      {
        user_id: opts.userId,
        admin_email: opts.email.trim().toLowerCase(),
        endpoint: opts.subscription.endpoint,
        p256dh: opts.subscription.keys.p256dh,
        auth: opts.subscription.keys.auth,
        user_agent: opts.userAgent?.slice(0, 300) ?? null,
        enabled: true,
        revoked_at: null,
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    )
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error(
      "admin_push upsert",
      error?.message ?? "missing",
      endpointFingerprint(opts.subscription.endpoint)
    );
    return { ok: false, error: "Naročnine ni bilo mogoče shraniti." };
  }

  return { ok: true, id: data.id };
}

export async function disableAdminPushSubscription(
  supabase: SupabaseClient,
  opts: { userId: string; endpoint?: string | null }
): Promise<{ ok: true; disabled: number } | { ok: false; error: string }> {
  let query = supabase
    .from("admin_push_subscriptions")
    .update({
      enabled: false,
      revoked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", opts.userId)
    .eq("enabled", true);

  if (opts.endpoint) {
    query = query.eq("endpoint", opts.endpoint);
  }

  const { data, error } = await query.select("id");
  if (error) {
    return { ok: false, error: "Odjava ni uspela." };
  }
  return { ok: true, disabled: data?.length ?? 0 };
}

/**
 * Enqueue one push job per enabled subscription for a paid order.
 * Dedupes with push_outbox.dedupe_key = order_paid:{orderId}:{subscriptionId}.
 */
export async function enqueueOrderPaidPushJobs(
  supabase: SupabaseClient,
  ctx: OrderEmailContext
): Promise<{ enqueued: number; skipped: number }> {
  if (!isWebPushConfigured()) {
    return { enqueued: 0, skipped: 0 };
  }

  const allowlist = getAdminAllowlist();
  if (allowlist.length === 0) return { enqueued: 0, skipped: 0 };

  const { data: subs } = await supabase
    .from("admin_push_subscriptions")
    .select("id, user_id, admin_email")
    .eq("enabled", true)
    .is("revoked_at", null)
    .in("admin_email", allowlist);

  let enqueued = 0;
  let skipped = 0;
  const title = "Novo plačano naročilo";
  const body = `Naročilo #${ctx.orderNumber} · ${formatEurFromCents(ctx.totalCents)}`;
  const targetPath = adminOrderTargetPath(ctx.orderNumber);
  const tag = `fortis-order-${ctx.orderNumber}`;

  for (const sub of subs ?? []) {
    if (!isEmailAdminAllowlisted(sub.admin_email)) {
      skipped += 1;
      continue;
    }
    const dedupeKey = `order_paid:${ctx.orderId}:${sub.id}`;
    const { error } = await supabase.from("push_outbox").insert({
      dedupe_key: dedupeKey,
      subscription_id: sub.id,
      order_id: ctx.orderId,
      template: "order_paid",
      title,
      body,
      target_path: targetPath,
      tag,
      payload: {
        orderNumber: ctx.orderNumber,
        totalCents: ctx.totalCents,
      },
      status: "pending",
    });
    if (error) {
      if (error.code === "23505") {
        skipped += 1;
        continue;
      }
      console.error("push_outbox insert", error.message);
      skipped += 1;
      continue;
    }
    enqueued += 1;
  }

  return { enqueued, skipped };
}

export async function enqueueTestPushForAdmin(
  supabase: SupabaseClient,
  opts: { userId: string; email: string; endpoint?: string | null }
): Promise<{ ok: true; enqueued: number } | { ok: false; error: string }> {
  if (!isEmailAdminAllowlisted(opts.email)) {
    return { ok: false, error: "Nimate skrbniških pravic." };
  }
  if (!isWebPushConfigured()) {
    return { ok: false, error: "Web Push ni konfiguriran." };
  }

  let query = supabase
    .from("admin_push_subscriptions")
    .select("id, endpoint")
    .eq("user_id", opts.userId)
    .eq("enabled", true)
    .is("revoked_at", null);

  if (opts.endpoint) {
    query = query.eq("endpoint", opts.endpoint);
  }

  const { data: subs } = await query;
  if (!subs?.length) {
    return { ok: false, error: "Na tej napravi ni aktivne naročnine." };
  }

  let enqueued = 0;
  const stamp = Date.now();
  for (const sub of subs) {
    const dedupeKey = `test:${opts.userId}:${sub.id}:${stamp}`;
    const { error } = await supabase.from("push_outbox").insert({
      dedupe_key: dedupeKey,
      subscription_id: sub.id,
      order_id: null,
      template: "test",
      title: "Testno obvestilo",
      body: "Obvestila o naročilih so omogočena.",
      target_path: "/admin/nastavitve",
      tag: `fortis-test-${stamp}`,
      payload: { test: true },
      status: "pending",
    });
    if (!error) enqueued += 1;
  }

  return { ok: true, enqueued };
}

export type PushSendResult =
  | { ok: true; statusCode: number }
  | {
      ok: false;
      permanent: boolean;
      error: string;
      statusCode: number | null;
      needsResubscribe: boolean;
    };

function isApplePushEndpoint(endpoint: string): boolean {
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === "web.push.apple.com" || host.endsWith(".push.apple.com");
  } catch {
    return false;
  }
}

async function loadWebPush() {
  // Named ESM interop — avoid relying on a missing default export.
  const mod = await import("web-push");
  return {
    setVapidDetails: mod.setVapidDetails,
    sendNotification: mod.sendNotification,
  };
}

function extractPushError(error: unknown): {
  statusCode: number | null;
  message: string;
  body: string;
} {
  const statusCode =
    error && typeof error === "object" && "statusCode" in error
      ? Number((error as { statusCode?: number }).statusCode)
      : NaN;
  const body =
    error && typeof error === "object" && "body" in error
      ? String((error as { body?: unknown }).body ?? "").slice(0, 240)
      : "";
  const message =
    error instanceof Error ? error.message.slice(0, 240) : "Push failed";
  return {
    statusCode: Number.isFinite(statusCode) ? statusCode : null,
    message: body ? `${message} (${body})` : message,
    body,
  };
}

async function sendWebPush(opts: {
  endpoint: string;
  p256dh: string;
  auth: string;
  title: string;
  body: string;
  targetPath: string;
  tag: string | null;
}): Promise<PushSendResult> {
  const vapid = vapidDetails();
  if (!vapid) {
    return {
      ok: false,
      permanent: false,
      error: "VAPID ni nastavljen.",
      statusCode: null,
      needsResubscribe: false,
    };
  }

  if (!isSafeAdminTargetPath(opts.targetPath)) {
    return {
      ok: false,
      permanent: true,
      error: "Neveljavna ciljna pot.",
      statusCode: null,
      needsResubscribe: false,
    };
  }

  const payload = JSON.stringify({
    title: opts.title,
    body: opts.body,
    tag: opts.tag ?? undefined,
    url: opts.targetPath,
    icon: "/admin/icons/icon-192.png",
    badge: "/admin/icons/icon-192.png",
  });

  try {
    const webpush = await loadWebPush();
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    // Apple Web Push is picky about extra headers (e.g. FCM Topic).
    const apple = isApplePushEndpoint(opts.endpoint);
    const result = await webpush.sendNotification(
      {
        endpoint: opts.endpoint,
        keys: { p256dh: opts.p256dh, auth: opts.auth },
      },
      payload,
      {
        TTL: 60 * 60,
        urgency: "high",
        contentEncoding: "aes128gcm",
        headers:
          !apple && opts.tag
            ? { Topic: opts.tag.replace(/[^a-zA-Z0-9-_]/g, "").slice(0, 32) }
            : undefined,
      }
    );
    return { ok: true, statusCode: result.statusCode ?? 201 };
  } catch (error) {
    const extracted = extractPushError(error);
    const permanent =
      extracted.statusCode === 404 || extracted.statusCode === 410;
    console.error(
      "web-push send",
      permanent ? "gone" : "transient",
      extracted.statusCode ?? "n/a",
      endpointFingerprint(opts.endpoint)
    );
    return {
      ok: false,
      permanent,
      error: extracted.message,
      statusCode: extracted.statusCode,
      needsResubscribe: permanent,
    };
  }
}

export type ImmediateAdminPushResult =
  | {
      ok: true;
      providerAccepted: true;
      statusCode: number;
      subscriptionId: string;
    }
  | {
      ok: false;
      error: string;
      needsResubscribe?: boolean;
      statusCode?: number | null;
    };

/**
 * Send a single-device admin push immediately (not via durable outbox worker).
 * Verifies subscription ownership for the requesting admin. Audit row only —
 * order notifications stay on push_outbox + processPushOutbox / cron.
 */
export async function sendImmediateAdminDevicePush(
  supabase: SupabaseClient,
  opts: {
    userId: string;
    email: string;
    endpoint: string;
    title: string;
    body: string;
    targetPath: string;
    template: string;
    dedupeKey: string;
    tag: string;
    payload?: Record<string, unknown>;
  }
): Promise<ImmediateAdminPushResult> {
  if (!isEmailAdminAllowlisted(opts.email)) {
    return { ok: false, error: "Nimate skrbniških pravic." };
  }
  if (!isWebPushConfigured()) {
    return { ok: false, error: "Web Push ni konfiguriran na strežniku." };
  }
  if (!opts.endpoint.trim()) {
    return {
      ok: false,
      error:
        "Na tej napravi ni lokalne push naročnine. Najprej omogočite obvestila.",
      needsResubscribe: true,
    };
  }
  if (!isSafeAdminTargetPath(opts.targetPath)) {
    return { ok: false, error: "Neveljavna ciljna pot obvestila." };
  }

  const { data: sub } = await supabase
    .from("admin_push_subscriptions")
    .select("id, endpoint, p256dh, auth, enabled, revoked_at, admin_email")
    .eq("user_id", opts.userId)
    .eq("endpoint", opts.endpoint)
    .maybeSingle();

  if (!sub || !sub.enabled || sub.revoked_at) {
    return {
      ok: false,
      error:
        "Naročnina te naprave ni shranjena ali je potekla. Znova omogočite obvestila.",
      needsResubscribe: true,
    };
  }
  if (!isEmailAdminAllowlisted(sub.admin_email)) {
    return { ok: false, error: "Nimate skrbniških pravic." };
  }

  const result = await sendWebPush({
    endpoint: sub.endpoint,
    p256dh: sub.p256dh,
    auth: sub.auth,
    title: opts.title,
    body: opts.body,
    targetPath: opts.targetPath,
    tag: opts.tag,
  });

  // Audit row (sent/failed) — does not rely on cron for delivery.
  const auditStatus = result.ok
    ? "sent"
    : result.permanent
      ? "skipped"
      : "failed";
  await supabase.from("push_outbox").insert({
    dedupe_key: opts.dedupeKey,
    subscription_id: sub.id,
    order_id: null,
    template: opts.template,
    title: opts.title,
    body: opts.body,
    target_path: opts.targetPath,
    tag: opts.tag,
    payload: { ...(opts.payload ?? {}), immediate: true },
    status: auditStatus,
    attempts: 1,
    sent_at: result.ok ? new Date().toISOString() : null,
    last_error: result.ok ? null : result.error,
    updated_at: new Date().toISOString(),
  });

  if (result.ok) {
    return {
      ok: true,
      providerAccepted: true,
      statusCode: result.statusCode,
      subscriptionId: sub.id,
    };
  }

  if (result.permanent) {
    await supabase
      .from("admin_push_subscriptions")
      .update({
        enabled: false,
        revoked_at: new Date().toISOString(),
        last_error: result.error,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sub.id);
  }

  return {
    ok: false,
    error: result.permanent
      ? "Naročnina naprave ni več veljavna (410/404). Znova omogočite obvestila."
      : `Ponudnik push ni sprejel obvestila${
          result.statusCode ? ` (${result.statusCode})` : ""
        }. Poskusite znova.`,
    needsResubscribe: result.needsResubscribe,
    statusCode: result.statusCode,
  };
}

/**
 * Send a single-device admin test push immediately (not via durable outbox worker).
 * Order notifications stay on push_outbox + processPushOutbox / cron.
 */
export async function sendImmediateTestPushForAdmin(
  supabase: SupabaseClient,
  opts: { userId: string; email: string; endpoint: string }
): Promise<ImmediateAdminPushResult> {
  const stamp = Date.now();
  return sendImmediateAdminDevicePush(supabase, {
    userId: opts.userId,
    email: opts.email,
    endpoint: opts.endpoint,
    title: "Testno obvestilo",
    body: "Obvestila o naročilih so omogočena.",
    targetPath: "/admin/nastavitve",
    template: "test",
    dedupeKey: `test:${opts.userId}:${stamp}`,
    tag: `fortis-test-${stamp}`,
    payload: { test: true },
  });
}

/** Process pending/failed push outbox rows. Never throws. */
export async function processPushOutbox(
  supabase: SupabaseClient,
  limit = 30
): Promise<{ sent: number; failed: number; skipped: number; disabled: number }> {
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let disabled = 0;

  if (!isWebPushConfigured()) {
    return { sent, failed, skipped, disabled };
  }

  const { data: rows } = await supabase
    .from("push_outbox")
    .select(
      "id, subscription_id, title, body, target_path, tag, attempts, status"
    )
    .in("status", ["pending", "failed"])
    .lte("scheduled_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(limit);

  for (const row of rows ?? []) {
    const { data: claimed } = await supabase
      .from("push_outbox")
      .update({
        status: "sending",
        attempts: (row.attempts ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .in("status", ["pending", "failed"])
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    const { data: sub } = await supabase
      .from("admin_push_subscriptions")
      .select(
        "id, user_id, admin_email, endpoint, p256dh, auth, enabled, revoked_at"
      )
      .eq("id", row.subscription_id)
      .maybeSingle();

    if (
      !sub ||
      !sub.enabled ||
      sub.revoked_at ||
      !isEmailAdminAllowlisted(sub.admin_email)
    ) {
      await supabase
        .from("push_outbox")
        .update({
          status: "skipped",
          last_error: "subscription_inactive_or_not_admin",
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      skipped += 1;
      continue;
    }

    const result = await sendWebPush({
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      title: row.title,
      body: row.body,
      targetPath: row.target_path,
      tag: row.tag,
    });

    if (result.ok) {
      await supabase
        .from("push_outbox")
        .update({
          status: "sent",
          sent_at: new Date().toISOString(),
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      sent += 1;
      continue;
    }

    if (result.permanent) {
      await supabase
        .from("admin_push_subscriptions")
        .update({
          enabled: false,
          revoked_at: new Date().toISOString(),
          last_error: result.error,
          updated_at: new Date().toISOString(),
        })
        .eq("id", sub.id);
      await supabase
        .from("push_outbox")
        .update({
          status: "skipped",
          last_error: result.error,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      disabled += 1;
      skipped += 1;
      continue;
    }

    const attempt = (row.attempts ?? 0) + 1;
    const backoffMin = Math.min(60, 5 * attempt);
    await supabase
      .from("push_outbox")
      .update({
        status: "failed",
        last_error: result.error,
        scheduled_at: new Date(Date.now() + backoffMin * 60 * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    failed += 1;
  }

  return { sent, failed, skipped, disabled };
}

export function absoluteAdminUrl(path: string): string | null {
  if (!isSafeAdminTargetPath(path)) return null;
  const site = getSiteUrl().replace(/\/$/, "");
  return `${site}${path}`;
}
