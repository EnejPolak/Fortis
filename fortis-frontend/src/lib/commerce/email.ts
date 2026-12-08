import type { SupabaseClient } from "@supabase/supabase-js";
import { ATELIER_ADDRESS_LINE } from "@/lib/commerce/atelier";
import { formatEurFromCents } from "@/lib/commerce/money";
import {
  buildMerchantOrderPaidEmailHtml,
  buildMerchantOrderPaidEmailText,
  getMerchantOrderEmail,
  merchantOrderPaidSubject,
  type MerchantOrderEmailContext,
} from "@/lib/commerce/merchant-order-email";
import {
  buildInvoiceEmailHtml,
  buildInvoiceEmailText,
  invoiceEmailSubject,
  type InvoiceEmailContext,
} from "@/lib/commerce/invoice-email";
import {
  buildOrderPaidEmailHtml,
  buildOrderPaidEmailText,
  orderPaidSubject,
  type OrderEmailContext,
} from "@/lib/commerce/order-confirmation-email";
import { escapeHtml } from "@/lib/commerce/stock-alerts";

export type EmailTemplate =
  | "order_paid"
  | "merchant_order_paid"
  | "ready_for_pickup"
  | "shipped"
  | "back_in_stock"
  | "stock_alert_confirm"
  | "invoice";

export type BackInStockEmailContext = {
  productName: string;
  brand: string;
  volumeLabel: string;
  priceLabel: string;
  imageUrl: string;
  productUrl: string;
  cancelUrl: string;
};

export type { OrderEmailContext };

export function isResendConfigured(): boolean {
  const key = process.env.RESEND_API_KEY?.trim();
  return Boolean(key && !key.includes("..."));
}

/**
 * When set, all transactional mail is delivered only to this address
 * (original recipient remains in the subject/body for debugging).
 * Never send live customer mail while testing.
 */
export function getEmailTestRecipient(): string | null {
  const v = process.env.EMAIL_TEST_RECIPIENT?.trim();
  if (!v || !v.includes("@")) return null;
  return v.toLowerCase();
}

function fromAddress(): string {
  return (
    process.env.EMAIL_FROM?.trim() ||
    process.env.ORDER_NOTIFY_FROM?.trim() ||
    process.env.RESEND_FROM?.trim() ||
    "FORTIS Niche Atelier <onboarding@resend.dev>"
  );
}

function buildSubject(template: EmailTemplate, orderNumber: string): string {
  switch (template) {
    case "order_paid":
      return orderPaidSubject(orderNumber);
    case "merchant_order_paid":
      return merchantOrderPaidSubject(orderNumber);
    case "ready_for_pickup":
      return `Naročilo ${orderNumber} je pripravljeno za prevzem`;
    case "shipped":
      return `Naročilo ${orderNumber} je odposlano`;
    case "invoice":
      return invoiceEmailSubject(orderNumber);
    case "back_in_stock":
    case "stock_alert_confirm":
      return orderNumber;
  }
}

function buildLegacyOrderHtml(
  template: Exclude<
    EmailTemplate,
    | "order_paid"
    | "merchant_order_paid"
    | "back_in_stock"
    | "stock_alert_confirm"
  >,
  ctx: OrderEmailContext
): string {
  const lines = ctx.items
    .map(
      (i) =>
        `<li>${escapeHtml(i.brand)} — ${escapeHtml(i.product_name)} (${escapeHtml(i.volume_label)}) × ${escapeHtml(String(i.quantity))} — ${escapeHtml(formatEurFromCents(i.line_cents))}</li>`
    )
    .join("");

  if (template === "ready_for_pickup") {
    return `
      <p>Spoštovani/a ${escapeHtml(ctx.fullName)},</p>
      <p>naročilo <strong>${escapeHtml(ctx.orderNumber)}</strong> je pripravljeno za osebni prevzem.</p>
      <p>${escapeHtml(ATELIER_ADDRESS_LINE)}</p>
      <ul>${lines}</ul>
      <p>Lep pozdrav,<br/>FORTIS Niche Atelier</p>
    `;
  }

  return `
    <p>Spoštovani/a ${escapeHtml(ctx.fullName)},</p>
    <p>naročilo <strong>${escapeHtml(ctx.orderNumber)}</strong> je odposlano.</p>
    ${
      ctx.trackingUrl
        ? `<p>Sledenje: <a href="${escapeHtml(ctx.trackingUrl)}">${escapeHtml(ctx.trackingUrl)}</a></p>`
        : ""
    }
    <ul>${lines}</ul>
    <p>Lep pozdrav,<br/>FORTIS Niche Atelier</p>
  `;
}

function buildOrderEmailContent(
  template: EmailTemplate,
  ctx: OrderEmailContext | MerchantOrderEmailContext
): { html: string; text?: string } {
  if (template === "order_paid") {
    return {
      html: buildOrderPaidEmailHtml(ctx),
      text: buildOrderPaidEmailText(ctx),
    };
  }
  if (template === "merchant_order_paid") {
    return {
      html: buildMerchantOrderPaidEmailHtml(ctx),
      text: buildMerchantOrderPaidEmailText(ctx),
    };
  }
  if (template === "ready_for_pickup" || template === "shipped") {
    return { html: buildLegacyOrderHtml(template, ctx) };
  }
  return { html: `<p>${escapeHtml(ctx.orderNumber)}</p>` };
}

function resolveDeliveryEmail(orderEmail: string): {
  to: string;
  subjectPrefix: string;
} {
  const testTo = getEmailTestRecipient();
  if (testTo) {
    return {
      to: testTo,
      subjectPrefix: `[TEST → ${orderEmail}] `,
    };
  }
  return { to: orderEmail.toLowerCase(), subjectPrefix: "" };
}

export async function enqueueOrderEmail(
  supabase: SupabaseClient,
  template: EmailTemplate,
  ctx: OrderEmailContext
): Promise<{ enqueued: boolean; reason?: string }> {
  const dedupeKey = `${template}:${ctx.orderId}`;
  const delivery = resolveDeliveryEmail(ctx.email);
  const subject =
    delivery.subjectPrefix + buildSubject(template, ctx.orderNumber);
  const content = buildOrderEmailContent(template, ctx);

  const { error } = await supabase.from("email_outbox").insert({
    dedupe_key: dedupeKey,
    template,
    to_email: delivery.to,
    subject,
    payload: {
      ...ctx,
      intended_email: ctx.email.toLowerCase(),
      html: content.html,
      text: content.text,
      // Future invoice PDF attachments belong here on the delivery payload —
      // never invent invoice numbers or claim a PDF is attached today.
      attachments: [] as Array<{
        filename: string;
        content: string;
        contentType: string;
      }>,
    },
    order_id: ctx.orderId,
    status: "pending",
  });

  if (error) {
    if (error.code === "23505") {
      return { enqueued: false, reason: "duplicate" };
    }
    console.error("email_outbox insert", error.message);
    return { enqueued: false, reason: error.message };
  }

  return { enqueued: true };
}

/**
 * Merchant paid-order alert. Dedupes as merchant_order_paid:{orderId}.
 * Respects EMAIL_TEST_RECIPIENT; logs intended merchant recipient without secrets.
 */
export async function enqueueMerchantOrderEmail(
  supabase: SupabaseClient,
  ctx: MerchantOrderEmailContext
): Promise<{ enqueued: boolean; reason?: string }> {
  const merchantTo = getMerchantOrderEmail();
  if (!merchantTo) {
    return { enqueued: false, reason: "MERCHANT_ORDER_EMAIL_missing" };
  }

  const delivery = resolveDeliveryEmail(merchantTo);
  if (delivery.subjectPrefix) {
    console.info(
      "merchant_order_email redirected",
      `intended=${merchantTo}`,
      `order=${ctx.orderNumber}`
    );
  }

  const subject =
    delivery.subjectPrefix + merchantOrderPaidSubject(ctx.orderNumber);
  const content = buildOrderEmailContent("merchant_order_paid", ctx);
  const dedupeKey = `merchant_order_paid:${ctx.orderId}`;

  const { error } = await supabase.from("email_outbox").insert({
    dedupe_key: dedupeKey,
    template: "merchant_order_paid",
    to_email: delivery.to,
    subject,
    payload: {
      ...ctx,
      intended_email: merchantTo,
      html: content.html,
      text: content.text,
      attachments: [],
    },
    order_id: ctx.orderId,
    status: "pending",
  });

  if (error) {
    if (error.code === "23505") {
      return { enqueued: false, reason: "duplicate" };
    }
    console.error("email_outbox insert merchant", error.message);
    return { enqueued: false, reason: error.message };
  }

  return { enqueued: true };
}

/** Generic transactional enqueue (stock alerts, confirmations, …). */
export async function enqueueTransactionalEmail(
  supabase: SupabaseClient,
  opts: {
    dedupeKey: string;
    template: EmailTemplate;
    toEmail: string;
    subject: string;
    html: string;
    text?: string;
    payload?: Record<string, unknown>;
    orderId?: string | null;
    attachments?: Array<{
      filename: string;
      content: string;
      contentType: string;
    }>;
  }
): Promise<{ enqueued: boolean; reason?: string; outboxId?: string }> {
  const delivery = resolveDeliveryEmail(opts.toEmail);
  const { data, error } = await supabase
    .from("email_outbox")
    .insert({
      dedupe_key: opts.dedupeKey,
      template: opts.template,
      to_email: delivery.to,
      subject: delivery.subjectPrefix + opts.subject,
      payload: {
        ...(opts.payload ?? {}),
        intended_email: opts.toEmail.toLowerCase(),
        html: opts.html,
        ...(opts.text ? { text: opts.text } : {}),
        ...(opts.attachments?.length
          ? { attachments: opts.attachments }
          : {}),
      },
      order_id: opts.orderId ?? null,
      status: "pending",
    })
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return { enqueued: false, reason: "duplicate" };
    }
    console.error("email_outbox insert", error.message);
    return { enqueued: false, reason: error.message };
  }
  return { enqueued: true, outboxId: data?.id };
}

/**
 * Queue invoice PDF delivery. Dedupe is per send_operation_id so deliberate
 * resends are new audited operations; retries of the same click are no-ops.
 */
export async function enqueueInvoiceEmail(
  supabase: SupabaseClient,
  opts: {
    dedupeKey: string;
    orderId: string;
    toEmail: string;
    ctx: InvoiceEmailContext;
    pdfBase64: string;
    filename: string;
  }
): Promise<{ enqueued: boolean; reason?: string; outboxId?: string }> {
  const html = buildInvoiceEmailHtml(opts.ctx);
  const text = buildInvoiceEmailText(opts.ctx);
  return enqueueTransactionalEmail(supabase, {
    dedupeKey: opts.dedupeKey,
    template: "invoice",
    toEmail: opts.toEmail,
    subject: invoiceEmailSubject(opts.ctx.orderNumber),
    html,
    text,
    orderId: opts.orderId,
    payload: {
      orderNumber: opts.ctx.orderNumber,
      filename: opts.filename,
    },
    attachments: [
      {
        filename: opts.filename,
        content: opts.pdfBase64,
        contentType: "application/pdf",
      },
    ],
  });
}

async function syncInvoiceSendFromOutbox(
  supabase: SupabaseClient,
  dedupeKey: string | null | undefined,
  update: {
    status: "provider_accepted" | "failed";
    providerMessageId?: string | null;
    lastError?: string | null;
  }
) {
  if (!dedupeKey?.startsWith("invoice:")) return;
  const patch: Record<string, unknown> = {
    status: update.status,
    last_error: update.lastError ?? null,
  };
  if (update.status === "provider_accepted") {
    patch.provider_accepted_at = new Date().toISOString();
    if (update.providerMessageId) {
      patch.provider_message_id = update.providerMessageId;
    }
  }
  await supabase
    .from("order_invoice_sends")
    .update(patch)
    .eq("dedupe_key", dedupeKey);
}

type OutboxAttachment = {
  filename: string;
  content: string;
  contentType?: string;
};

async function sendViaResend(row: {
  to_email: string;
  subject: string;
  payload: {
    html?: string;
    text?: string;
    attachments?: OutboxAttachment[];
  };
  dedupe_key?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; error: string; skip?: boolean }> {
  if (!isResendConfigured()) {
    return {
      ok: false,
      skip: true,
      error: "RESEND_API_KEY ni nastavljen — e-pošta ni bila poslana.",
    };
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
    "Content-Type": "application/json",
  };
  if (row.dedupe_key) {
    // Resend provider idempotency (bounded key length)
    headers["Idempotency-Key"] = row.dedupe_key.slice(0, 256);
  }

  const body: Record<string, unknown> = {
    from: fromAddress(),
    to: [row.to_email],
    subject: row.subject,
    html: row.payload?.html ?? `<p>${row.subject}</p>`,
  };
  if (row.payload?.text) {
    body.text = row.payload.text;
  }
  // Only forward real attachments when present (future invoice PDF support).
  const attachments = (row.payload?.attachments ?? []).filter(
    (a) => a?.filename && a?.content
  );
  if (attachments.length > 0) {
    body.attachments = attachments.map((a) => ({
      filename: a.filename,
      content: a.content,
      ...(a.contentType ? { content_type: a.contentType } : {}),
    }));
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    message?: string;
  };

  if (!res.ok) {
    return {
      ok: false,
      error: json.message ?? `Resend HTTP ${res.status}`,
    };
  }

  return { ok: true, id: json.id ?? "unknown" };
}

async function markSubscriptionNotified(
  supabase: SupabaseClient,
  payload: Record<string, unknown>
) {
  const subscriptionId =
    typeof payload.subscriptionId === "string" ? payload.subscriptionId : null;
  if (!subscriptionId) return;
  await supabase
    .from("stock_alert_subscriptions")
    .update({
      status: "notified",
      notified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId)
    .eq("status", "active");
}

/** Process pending/failed outbox rows. Never throws — payment must not roll back. */
export async function processEmailOutbox(
  supabase: SupabaseClient,
  limit = 20
): Promise<{ sent: number; failed: number; skipped: number; deferred: number }> {
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let deferred = 0;

  const { data: rows } = await supabase
    .from("email_outbox")
    .select("id, to_email, subject, payload, attempts, status, template, dedupe_key")
    .in("status", ["pending", "failed"])
    .lte("scheduled_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(limit);

  for (const row of rows ?? []) {
    const { data: claimed } = await supabase
      .from("email_outbox")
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

    const payload = (row.payload ?? {}) as Record<string, unknown> & {
      html?: string;
      text?: string;
      attachments?: OutboxAttachment[];
      variantId?: string;
      subscriptionId?: string;
    };

    // Defer back-in-stock if variant sold out / cancelled before delivery
    if (row.template === "back_in_stock") {
      const subscriptionId =
        typeof payload.subscriptionId === "string"
          ? payload.subscriptionId
          : null;
      const variantId =
        typeof payload.variantId === "string" ? payload.variantId : null;

      if (subscriptionId) {
        const { data: sub } = await supabase
          .from("stock_alert_subscriptions")
          .select("status")
          .eq("id", subscriptionId)
          .maybeSingle();
        if (!sub || sub.status === "cancelled") {
          await supabase
            .from("email_outbox")
            .update({
              status: "skipped",
              last_error: "subscription_cancelled",
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
          skipped += 1;
          continue;
        }
      }

      if (variantId) {
        const { isVariantNotifyEligible } = await import(
          "@/lib/commerce/stock-alerts"
        );
        const eligible = await isVariantNotifyEligible(supabase, variantId);
        if (!eligible.ok) {
          await supabase
            .from("email_outbox")
            .update({
              status: "pending",
              last_error: "deferred_not_in_stock",
              scheduled_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
          deferred += 1;
          continue;
        }
      }
    }

    const result = await sendViaResend({
      to_email: row.to_email,
      subject: row.subject,
      payload,
      dedupe_key: row.dedupe_key,
    });

    if (result.ok) {
      await supabase
        .from("email_outbox")
        .update({
          status: "sent",
          provider_message_id: result.id,
          sent_at: new Date().toISOString(),
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      if (row.template === "back_in_stock") {
        await markSubscriptionNotified(supabase, payload);
      }
      await syncInvoiceSendFromOutbox(supabase, row.dedupe_key, {
        status: "provider_accepted",
        providerMessageId: result.id,
        lastError: null,
      });
      sent += 1;
    } else if (result.skip) {
      // Recoverable: keep pending so cron retries when credentials appear.
      await supabase
        .from("email_outbox")
        .update({
          status: "pending",
          last_error: result.error,
          scheduled_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      skipped += 1;
    } else {
      const attempt = (row.attempts ?? 0) + 1;
      const backoffMin = Math.min(60, 5 * attempt);
      await supabase
        .from("email_outbox")
        .update({
          status: "failed",
          last_error: result.error,
          scheduled_at: new Date(
            Date.now() + backoffMin * 60 * 1000
          ).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      await syncInvoiceSendFromOutbox(supabase, row.dedupe_key, {
        status: "failed",
        lastError: result.error,
      });
      failed += 1;
    }
  }

  return { sent, failed, skipped, deferred };
}

/**
 * Claim + send a single outbox row by dedupe key (immediate path for admin tests).
 * Does not throw. Never exposes provider credentials.
 */
export async function processEmailOutboxByDedupeKey(
  supabase: SupabaseClient,
  dedupeKey: string
): Promise<
  | { status: "sent"; providerMessageId: string }
  | { status: "failed"; error: string }
  | { status: "skipped"; error: string }
  | { status: "queued"; error: string }
  | { status: "missing" }
> {
  const { data: row } = await supabase
    .from("email_outbox")
    .select("id, to_email, subject, payload, attempts, status, template, dedupe_key")
    .eq("dedupe_key", dedupeKey)
    .maybeSingle();

  if (!row) return { status: "missing" };

  const { data: claimed } = await supabase
    .from("email_outbox")
    .update({
      status: "sending",
      attempts: (row.attempts ?? 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .in("status", ["pending", "failed"])
    .select("id")
    .maybeSingle();

  if (!claimed) {
    if (row.status === "sent") {
      const payload = (row.payload ?? {}) as { provider_message_id?: string };
      return {
        status: "sent",
        providerMessageId:
          typeof payload.provider_message_id === "string"
            ? payload.provider_message_id
            : "already-sent",
      };
    }
    return { status: "queued", error: "Vrstica je že v obdelavi." };
  }

  const payload = (row.payload ?? {}) as Record<string, unknown> & {
    html?: string;
    text?: string;
    attachments?: OutboxAttachment[];
  };

  const result = await sendViaResend({
    to_email: row.to_email,
    subject: row.subject,
    payload,
    dedupe_key: row.dedupe_key,
  });

  if (result.ok) {
    await supabase
      .from("email_outbox")
      .update({
        status: "sent",
        provider_message_id: result.id,
        sent_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    await syncInvoiceSendFromOutbox(supabase, row.dedupe_key, {
      status: "provider_accepted",
      providerMessageId: result.id,
      lastError: null,
    });
    return { status: "sent", providerMessageId: result.id };
  }

  if (result.skip) {
    await supabase
      .from("email_outbox")
      .update({
        status: "pending",
        last_error: result.error,
        scheduled_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    return { status: "skipped", error: result.error };
  }

  const attempt = (row.attempts ?? 0) + 1;
  const backoffMin = Math.min(60, 5 * attempt);
  await supabase
    .from("email_outbox")
    .update({
      status: "failed",
      last_error: result.error,
      scheduled_at: new Date(Date.now() + backoffMin * 60 * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);
  await syncInvoiceSendFromOutbox(supabase, row.dedupe_key, {
    status: "failed",
    lastError: result.error,
  });
  return { status: "failed", error: result.error };
}
