import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { enqueueOrderPaidPushJobs } from "@/lib/commerce/admin-push";
import {
  ASYNC_PAYMENT_HOLD_MS,
  paymentStatusAfterTerminalEvent,
} from "@/lib/commerce/checkout-payment";
import {
  enqueueMerchantOrderEmail,
  enqueueOrderEmail,
} from "@/lib/commerce/email";
import {
  commitReservations,
  releaseReservations,
} from "@/lib/commerce/inventory";
import { scheduleCommerceOutboxDrain } from "@/lib/commerce/outbox-drain";
import { getStripe } from "@/stripe";
import { getServiceSupabase } from "@/lib/supabase/admin";
import {
  productSlugsForOrder,
  safeRevalidateStorefrontStock,
} from "@/lib/catalog/revalidate-catalog";

export const runtime = "nodejs";
/** Allow Next.js `after()` outbox drain to finish after Stripe gets 200. */
export const maxDuration = 60;

async function loadOrderEmailContext(orderId: string) {
  const supabase = getServiceSupabase();
  if (!supabase) return null;

  const { data: order } = await supabase
    .from("orders")
    .select(
      "id, order_number, email, full_name, phone, notes, fulfillment, subtotal_cents, shipping_cents, tax_cents, vat_rate_bps, vat_included_cents, net_cents, total_cents, tracking_url, shipping_address, shipping_service_label, user_id, paid_at, created_at"
    )
    .eq("id", orderId)
    .maybeSingle();

  if (!order) return null;

  const { data: items } = await supabase
    .from("order_items")
    .select(
      "product_name, brand, volume_label, quantity, unit_cents, line_cents, image_src"
    )
    .eq("order_id", orderId);

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    email: order.email,
    fullName: order.full_name,
    phone: order.phone,
    notes: order.notes,
    fulfillment: order.fulfillment,
    shippingServiceLabel: order.shipping_service_label ?? null,
    subtotalCents: order.subtotal_cents,
    shippingCents: order.shipping_cents,
    taxCents: order.tax_cents ?? 0,
    vatRateBps: order.vat_rate_bps ?? null,
    vatIncludedCents: order.vat_included_cents ?? null,
    totalCents: order.total_cents,
    trackingUrl: order.tracking_url,
    shippingAddress: order.shipping_address,
    userId: order.user_id,
    paidAt: order.paid_at,
    createdAt: order.created_at,
    items: items ?? [],
  };
}

/**
 * Mark order paid only when Stripe amount/currency/status match.
 * Never demotes an already-paid order.
 */
async function markPaid(
  orderId: string,
  opts: {
    paymentIntentId: string | null;
    sessionId: string | null;
    amountTotal: number | null;
    currency: string | null;
    paymentStatus: string | null;
  }
) {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false as const, reason: "no_supabase" };

  const { data: order } = await supabase
    .from("orders")
    .select(
      "id, payment_status, total_cents, currency, stripe_checkout_session_id, stripe_payment_intent_id"
    )
    .eq("id", orderId)
    .maybeSingle();

  if (!order) return { ok: false as const, reason: "order_missing" };
  if (order.payment_status === "paid") {
    await commitReservations(supabase, orderId);
    return { ok: true as const, already: true };
  }

  if (opts.paymentStatus && opts.paymentStatus !== "paid") {
    return { ok: false as const, reason: "payment_not_paid" };
  }

  // Bind Stripe objects to the order — reject cross-order association.
  if (
    opts.sessionId &&
    order.stripe_checkout_session_id &&
    opts.sessionId !== order.stripe_checkout_session_id
  ) {
    console.error("stripe session mismatch", { orderId });
    return { ok: false as const, reason: "session_mismatch" };
  }
  if (
    opts.paymentIntentId &&
    order.stripe_payment_intent_id &&
    opts.paymentIntentId !== order.stripe_payment_intent_id
  ) {
    console.error("stripe payment_intent mismatch", { orderId });
    return { ok: false as const, reason: "payment_intent_mismatch" };
  }

  // Fail closed: never mark paid without an authoritative Stripe amount/currency.
  if (opts.amountTotal == null) {
    console.error("stripe amount missing", { orderId });
    return { ok: false as const, reason: "amount_missing" };
  }
  if (opts.amountTotal !== order.total_cents) {
    console.error("stripe amount mismatch", {
      orderId,
      expected: order.total_cents,
      got: opts.amountTotal,
    });
    return { ok: false as const, reason: "amount_mismatch" };
  }

  if (!opts.currency) {
    console.error("stripe currency missing", orderId);
    return { ok: false as const, reason: "currency_missing" };
  }
  if (opts.currency.toLowerCase() !== (order.currency ?? "eur").toLowerCase()) {
    console.error("stripe currency mismatch", orderId);
    return { ok: false as const, reason: "currency_mismatch" };
  }

  const { data: updated, error } = await supabase
    .from("orders")
    .update({
      payment_status: "paid",
      paid_at: new Date().toISOString(),
      stripe_payment_intent_id:
        opts.paymentIntentId ?? order.stripe_payment_intent_id,
      stripe_checkout_session_id:
        opts.sessionId ?? order.stripe_checkout_session_id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .neq("payment_status", "paid")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("markPaid update", error.message);
    return { ok: false as const, reason: "update_failed" };
  }

  // Race: another worker already paid — still commit reservations
  await commitReservations(supabase, orderId);

  if (updated) {
    const ctx = await loadOrderEmailContext(orderId);
    if (ctx) {
      // Persist customer + merchant + push jobs; never throw into payment path.
      await enqueueOrderEmail(supabase, "order_paid", ctx).catch((error) => {
        console.error("enqueue order_paid", error);
      });
      await enqueueMerchantOrderEmail(supabase, ctx).catch((error) => {
        console.error("enqueue merchant_order_paid", error);
      });
      await enqueueOrderPaidPushJobs(supabase, ctx).catch((error) => {
        console.error("enqueue order_paid push", error);
      });
      // Durable rows are already in outbox. Prompt drain via after() so the
      // platform keeps working after the webhook response (not bare void).
      // Daily cron remains retry/recovery (Vercel Hobby: once per day).
      scheduleCommerceOutboxDrain({ emailLimit: 8, pushLimit: 20 });
    }
  }

  return { ok: true as const, already: false };
}

/**
 * Stripe async/delayed methods: session completes before funds clear.
 * Hold inventory (payment_status=processing) and extend reservation TTL.
 */
async function holdAsyncPayment(orderId: string, sessionId: string) {
  const supabase = getServiceSupabase();
  if (!supabase) return;

  const { data: order } = await supabase
    .from("orders")
    .select("id, payment_status, stripe_checkout_session_id")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) return;
  if (order.payment_status === "paid") {
    await commitReservations(supabase, orderId);
    return;
  }
  if (
    order.stripe_checkout_session_id &&
    order.stripe_checkout_session_id !== sessionId
  ) {
    console.error("async hold session mismatch", { orderId });
    return;
  }

  const holdUntil = new Date(Date.now() + ASYNC_PAYMENT_HOLD_MS).toISOString();

  await supabase
    .from("orders")
    .update({
      payment_status: "processing",
      stripe_checkout_session_id: sessionId,
      reservation_expires_at: holdUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .in("payment_status", ["pending", "processing"]);

  await supabase
    .from("inventory_reservations")
    .update({
      expires_at: holdUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("order_id", orderId)
    .eq("status", "active");
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const supabase = getServiceSupabase();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!stripe || !supabase) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  if (!webhookSecret || webhookSecret.includes("...")) {
    return NextResponse.json(
      { error: "Webhook secret not configured" },
      { status: 503 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const payload = await request.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const { error: insertError } = await supabase
    .from("processed_stripe_events")
    .insert({ event_id: event.id });

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    console.error("event log failed", insertError.message);
  }

  let stockOrderId: string | null = null;

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId =
          session.metadata?.order_id || session.client_reference_id || null;
        if (!orderId) break;
        stockOrderId = orderId;

        if (session.payment_status === "paid") {
          await markPaid(orderId, {
            paymentIntentId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id ?? null,
            sessionId: session.id,
            amountTotal: session.amount_total,
            currency: session.currency,
            paymentStatus: session.payment_status,
          });
        } else {
          // Delayed/async method: hold stock until succeed/fail (do not oversell).
          await holdAsyncPayment(orderId, session.id);
        }
        break;
      }
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId =
          session.metadata?.order_id || session.client_reference_id || null;
        if (orderId) {
          stockOrderId = orderId;
          await markPaid(orderId, {
            paymentIntentId:
              typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id ?? null,
            sessionId: session.id,
            amountTotal: session.amount_total,
            currency: session.currency,
            paymentStatus: "paid",
          });
        }
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId =
          session.metadata?.order_id || session.client_reference_id || null;
        if (orderId) {
          stockOrderId = orderId;
          const { data: existing } = await supabase
            .from("orders")
            .select("payment_status")
            .eq("id", orderId)
            .maybeSingle();
          const next = paymentStatusAfterTerminalEvent(
            existing?.payment_status ?? "pending",
            "fail"
          );
          if (next === "failed") {
            await supabase
              .from("orders")
              .update({
                payment_status: "failed",
                updated_at: new Date().toISOString(),
              })
              .eq("id", orderId)
              .in("payment_status", ["pending", "processing"]);
            await releaseReservations(supabase, orderId, "release");
          }
        }
        break;
      }
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        const orderId =
          session.metadata?.order_id || session.client_reference_id || null;
        if (orderId) {
          stockOrderId = orderId;
          const { data: order } = await supabase
            .from("orders")
            .select("payment_status")
            .eq("id", orderId)
            .maybeSingle();

          const next = paymentStatusAfterTerminalEvent(
            order?.payment_status ?? "pending",
            "expire"
          );
          if (order?.payment_status === "paid" || next === "paid") {
            await commitReservations(supabase, orderId);
          } else if (next === "cancelled") {
            await supabase
              .from("orders")
              .update({
                payment_status: "cancelled",
                updated_at: new Date().toISOString(),
              })
              .eq("id", orderId)
              .eq("payment_status", "pending");
            await releaseReservations(supabase, orderId, "expired");
          }
          // processing → leave held until async fail/succeed (session expire alone is not enough)
        }
        break;
      }
      case "payment_intent.succeeded": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const orderId = pi.metadata?.order_id;
        if (orderId) {
          stockOrderId = orderId;
          await markPaid(orderId, {
            paymentIntentId: pi.id,
            sessionId: null,
            amountTotal: pi.amount_received || pi.amount,
            currency: pi.currency,
            paymentStatus: "paid",
          });
        }
        break;
      }
      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const orderId = pi.metadata?.order_id;
        if (orderId) {
          const { data: existing } = await supabase
            .from("orders")
            .select("payment_status")
            .eq("id", orderId)
            .maybeSingle();
          const next = paymentStatusAfterTerminalEvent(
            existing?.payment_status ?? "pending",
            "fail"
          );
          if (next === "failed") {
            await supabase
              .from("orders")
              .update({
                payment_status: "failed",
                updated_at: new Date().toISOString(),
              })
              .eq("id", orderId)
              .in("payment_status", ["pending", "processing"]);
            // Card failures usually leave reservation for retry; async holds release on
            // checkout.session.async_payment_failed. Do not release here for pending cards.
          }
        }
        break;
      }
      default:
        break;
    }
  } catch (err) {
    console.error("webhook handler error", err instanceof Error ? err.message : err);
    // Delete event id so Stripe retries (only if we inserted it this request)
    // Safer: return 500 without deleting — Stripe will retry; duplicate guard handles re-entry
    // But we already inserted event id — remove so retry can reprocess
    await supabase.from("processed_stripe_events").delete().eq("event_id", event.id);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded" ||
    event.type === "checkout.session.async_payment_failed" ||
    event.type === "checkout.session.expired" ||
    event.type === "payment_intent.succeeded"
  ) {
    const slugs = stockOrderId ? await productSlugsForOrder(stockOrderId) : [];
    safeRevalidateStorefrontStock(slugs);
  }

  return NextResponse.json({ received: true });
}
