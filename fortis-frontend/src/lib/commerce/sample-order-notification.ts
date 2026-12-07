/**
 * Admin sample “test order” notifications.
 * Reuses merchant email template + immediate admin push.
 * Never creates orders, touches inventory, or calls Stripe.
 */

import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  sendImmediateAdminDevicePush,
  type ImmediateAdminPushResult,
} from "@/lib/commerce/admin-push";
import {
  enqueueTransactionalEmail,
  getEmailTestRecipient,
  isResendConfigured,
  processEmailOutboxByDedupeKey,
} from "@/lib/commerce/email";
import { formatEurFromCents } from "@/lib/commerce/money";
import {
  buildMerchantOrderPaidEmailHtml,
  buildMerchantOrderPaidEmailText,
  getMerchantOrderEmail,
  merchantOrderPaidSubject,
  type MerchantOrderEmailContext,
} from "@/lib/commerce/merchant-order-email";
import { breakdownInclusiveGross } from "@/lib/commerce/vat";
import { getSiteUrl } from "@/lib/site";

export const SAMPLE_ORDER_REF = "TEST — ni pravo naročilo";

export const SAMPLE_ORDER_TEST_NOTICE =
  "TO JE TESTNO OBVESTILO. Nakup ni bil opravljen, naročilo ni bilo ustvarjeno in zaloga ni bila spremenjena.";

const RATE_LIMIT_MS = 60_000;
const recentByUser = new Map<string, number>();

export type SampleChannelStatus =
  | "provider_accepted"
  | "queued"
  | "failed"
  | "skipped";

export type SampleEmailResult = {
  attempted: boolean;
  status: SampleChannelStatus;
  intendedMerchantEmail: string | null;
  deliveredTo: string | null;
  testRedirectActive: boolean;
  subject: string | null;
  inboxDeliveryConfirmed: false;
  error: string | null;
};

export type SamplePushResult = {
  attempted: boolean;
  status: SampleChannelStatus;
  providerAccepted: boolean;
  deviceDisplayConfirmed: false;
  needsEnable: boolean;
  error: string | null;
};

export type SampleOrderNotificationResult = {
  requestId: string;
  rateLimited: boolean;
  email: SampleEmailResult;
  push: SamplePushResult;
};

function settingsUrl(): string {
  const site = getSiteUrl()?.replace(/\/$/, "") || "";
  return site ? `${site}/admin/nastavitve` : "/admin/nastavitve";
}

/** Internally consistent sample merchant context (no real order id / FK). */
export function buildSampleMerchantOrderContext(
  requestId: string
): MerchantOrderEmailContext {
  const items = [
    {
      brand: "FORTIS",
      product_name: "Néo Sillage",
      volume_label: "100 ml",
      quantity: 1,
      unit_cents: 18900,
      line_cents: 18900,
    },
    {
      brand: "Almost Human",
      product_name: "Kinetic Aura",
      volume_label: "50 ml",
      quantity: 2,
      unit_cents: 9800,
      line_cents: 19600,
    },
  ] as const;
  const subtotalCents = items.reduce((sum, i) => sum + i.line_cents, 0);
  const shippingCents = 490;
  const totalCents = subtotalCents + shippingCents;
  const vat = breakdownInclusiveGross({ subtotalCents, shippingCents });
  const now = new Date().toISOString();

  return {
    // Synthetic id for template payload only — never written as orders.id FK.
    orderId: `sample-${requestId}`,
    orderNumber: SAMPLE_ORDER_REF,
    email: "kupec@primer.fortis",
    fullName: "Ana Primer",
    phone: "+386 40 000 000",
    fulfillment: "delivery",
    shippingServiceLabel: "Dostava — GLS",
    subtotalCents,
    shippingCents,
    vatRateBps: vat.rateBps,
    vatIncludedCents: vat.vatIncludedCents,
    totalCents,
    items: [...items],
    shippingAddress: {
      fullName: "Ana Primer",
      line1: "Trubarjeva cesta 1",
      city: "Ljubljana",
      postalCode: "1000",
      country: "SI",
      phone: "+386 40 000 000",
    },
    paidAt: now,
    createdAt: now,
    notes: "Vzorčno obvestilo — nakup ni bil opravljen.",
    adminCtaHref: settingsUrl(),
    testNotice: SAMPLE_ORDER_TEST_NOTICE,
  };
}

export function checkSampleOrderRateLimit(userId: string): {
  ok: boolean;
  retryAfterMs: number;
} {
  const now = Date.now();
  const last = recentByUser.get(userId);
  if (last && now - last < RATE_LIMIT_MS) {
    return { ok: false, retryAfterMs: RATE_LIMIT_MS - (now - last) };
  }
  return { ok: true, retryAfterMs: 0 };
}

function markSampleOrderRateLimit(userId: string): void {
  recentByUser.set(userId, Date.now());
}

/**
 * Durable cross-instance check via recent sample email/push outbox rows.
 * Email keys are global (admin tool); push keys are per-user.
 */
async function checkSampleOrderRateLimitDb(
  supabase: SupabaseClient,
  userId: string
): Promise<{ ok: boolean; retryAfterMs: number }> {
  const since = new Date(Date.now() - RATE_LIMIT_MS).toISOString();
  const [emailRows, pushRows] = await Promise.all([
    supabase
      .from("email_outbox")
      .select("created_at")
      .like("dedupe_key", "merchant_order_paid_test:%")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("push_outbox")
      .select("created_at")
      .like("dedupe_key", `sample_order_test:${userId}:%`)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const latest = Math.max(
    emailRows.data?.[0]?.created_at
      ? new Date(emailRows.data[0].created_at).getTime()
      : 0,
    pushRows.data?.[0]?.created_at
      ? new Date(pushRows.data[0].created_at).getTime()
      : 0
  );
  if (latest && Date.now() - latest < RATE_LIMIT_MS) {
    return { ok: false, retryAfterMs: RATE_LIMIT_MS - (Date.now() - latest) };
  }
  return { ok: true, retryAfterMs: 0 };
}

function emptyEmail(partial?: Partial<SampleEmailResult>): SampleEmailResult {
  return {
    attempted: false,
    status: "skipped",
    intendedMerchantEmail: null,
    deliveredTo: null,
    testRedirectActive: false,
    subject: null,
    inboxDeliveryConfirmed: false,
    error: null,
    ...partial,
  };
}

function emptyPush(partial?: Partial<SamplePushResult>): SamplePushResult {
  return {
    attempted: false,
    status: "skipped",
    providerAccepted: false,
    deviceDisplayConfirmed: false,
    needsEnable: false,
    error: null,
    ...partial,
  };
}

async function sendSampleMerchantEmail(
  supabase: SupabaseClient,
  requestId: string,
  ctx: MerchantOrderEmailContext
): Promise<SampleEmailResult> {
  const merchantTo = getMerchantOrderEmail();
  const testTo = getEmailTestRecipient();
  const testRedirectActive = Boolean(testTo);
  const subjectBase = `[TEST] ${merchantOrderPaidSubject(ctx.orderNumber)}`;
  const deliveredTo = testTo ?? merchantTo;

  if (!merchantTo) {
    return emptyEmail({
      attempted: true,
      status: "failed",
      intendedMerchantEmail: null,
      deliveredTo: null,
      testRedirectActive,
      subject: subjectBase,
      error: "MERCHANT_ORDER_EMAIL ni nastavljen na strežniku.",
    });
  }

  if (!isResendConfigured()) {
    return emptyEmail({
      attempted: true,
      status: "failed",
      intendedMerchantEmail: merchantTo,
      deliveredTo,
      testRedirectActive,
      subject: subjectBase,
      error: "RESEND_API_KEY ni nastavljen — e-pošta ni bila poslana.",
    });
  }

  const dedupeKey = `merchant_order_paid_test:${requestId}`;
  const html = buildMerchantOrderPaidEmailHtml(ctx);
  const text = buildMerchantOrderPaidEmailText(ctx);

  const enqueued = await enqueueTransactionalEmail(supabase, {
    dedupeKey,
    template: "merchant_order_paid",
    toEmail: merchantTo,
    subject: subjectBase,
    html,
    text,
    orderId: null,
    payload: {
      sample: true,
      test: true,
      requestId,
      orderNumber: ctx.orderNumber,
      // Avoid writing synthetic UUID into FK-looking payload fields used elsewhere.
      orderId: null,
    },
  });

  if (!enqueued.enqueued) {
    return emptyEmail({
      attempted: true,
      status: "failed",
      intendedMerchantEmail: merchantTo,
      deliveredTo,
      testRedirectActive,
      subject: subjectBase,
      error: enqueued.reason ?? "Vstavljanje v email_outbox ni uspelo.",
    });
  }

  if (testRedirectActive) {
    console.info(
      "sample_merchant_order_email redirected",
      `intended=${merchantTo}`,
      `request=${requestId}`
    );
  }

  const processed = await processEmailOutboxByDedupeKey(supabase, dedupeKey);

  if (processed.status === "sent") {
    return emptyEmail({
      attempted: true,
      status: "provider_accepted",
      intendedMerchantEmail: merchantTo,
      deliveredTo,
      testRedirectActive,
      subject: testRedirectActive
        ? `[TEST → ${merchantTo}] ${subjectBase}`
        : subjectBase,
      error: null,
    });
  }

  if (processed.status === "missing") {
    return emptyEmail({
      attempted: true,
      status: "failed",
      intendedMerchantEmail: merchantTo,
      deliveredTo,
      testRedirectActive,
      subject: subjectBase,
      error: "Vrstica v email_outbox ni bila najdena po vstavljanju.",
    });
  }

  if (processed.status === "queued" || processed.status === "skipped") {
    return emptyEmail({
      attempted: true,
      status: processed.status,
      intendedMerchantEmail: merchantTo,
      deliveredTo,
      testRedirectActive,
      subject: subjectBase,
      error: processed.error,
    });
  }

  return emptyEmail({
    attempted: true,
    status: "failed",
    intendedMerchantEmail: merchantTo,
    deliveredTo,
    testRedirectActive,
    subject: subjectBase,
    error: processed.error,
  });
}

async function sendSampleOrderPush(
  supabase: SupabaseClient,
  opts: {
    userId: string;
    email: string;
    endpoint: string | null;
    requestId: string;
    ctx: MerchantOrderEmailContext;
  }
): Promise<SamplePushResult> {
  if (!opts.endpoint?.trim()) {
    return emptyPush({
      attempted: false,
      status: "skipped",
      needsEnable: true,
      error:
        "Na tej napravi ni lokalne push naročnine. Omogočite obvestila zgoraj, nato znova pošljite test naročila (e-pošta je lahko že uspela).",
    });
  }

  const title = `[TEST] Novo plačano naročilo`;
  const body = `Naročilo #${opts.ctx.orderNumber} · ${formatEurFromCents(opts.ctx.totalCents)}`;
  const stamp = Date.now();
  const result: ImmediateAdminPushResult = await sendImmediateAdminDevicePush(
    supabase,
    {
      userId: opts.userId,
      email: opts.email,
      endpoint: opts.endpoint,
      title,
      body,
      targetPath: "/admin/nastavitve",
      template: "sample_order_test",
      dedupeKey: `sample_order_test:${opts.userId}:${opts.requestId}`,
      tag: `fortis-sample-${stamp}`,
      payload: {
        sample: true,
        test: true,
        requestId: opts.requestId,
        orderNumber: opts.ctx.orderNumber,
      },
    }
  );

  if (result.ok) {
    return emptyPush({
      attempted: true,
      status: "provider_accepted",
      providerAccepted: true,
      error: null,
    });
  }

  return emptyPush({
    attempted: true,
    status: "failed",
    needsEnable: Boolean(result.needsResubscribe),
    error: result.error,
  });
}

/**
 * Send sample merchant email + current-device admin push independently.
 * No orders / inventory / Stripe / customer mail.
 */
export async function sendSampleOrderNotification(
  supabase: SupabaseClient,
  opts: {
    userId: string;
    email: string;
    endpoint: string | null;
  }
): Promise<SampleOrderNotificationResult> {
  const memRate = checkSampleOrderRateLimit(opts.userId);
  const dbRate = await checkSampleOrderRateLimitDb(supabase, opts.userId);
  const rate = !memRate.ok
    ? memRate
    : !dbRate.ok
      ? dbRate
      : { ok: true, retryAfterMs: 0 };
  if (!rate.ok) {
    const seconds = Math.ceil(rate.retryAfterMs / 1000);
    return {
      requestId: "",
      rateLimited: true,
      email: emptyEmail({
        error: `Počakajte še približno ${seconds} s pred naslednjim testom.`,
      }),
      push: emptyPush({
        error: `Počakajte še približno ${seconds} s pred naslednjim testom.`,
      }),
    };
  }

  markSampleOrderRateLimit(opts.userId);
  const requestId = randomUUID();
  const ctx = buildSampleMerchantOrderContext(requestId);

  const [email, push] = await Promise.all([
    sendSampleMerchantEmail(supabase, requestId, ctx),
    sendSampleOrderPush(supabase, {
      userId: opts.userId,
      email: opts.email,
      endpoint: opts.endpoint,
      requestId,
      ctx,
    }),
  ]);

  return { requestId, rateLimited: false, email, push };
}
