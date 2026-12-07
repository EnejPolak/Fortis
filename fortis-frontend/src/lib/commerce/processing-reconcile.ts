/**
 * Reconcile orders stuck in payment_status=processing after async Stripe methods.
 *
 * Timeout alone must NEVER release stock while Stripe still reports a payment
 * that could settle. Unknown / provider errors leave the hold in place and may
 * extend reservation TTL. Release only when Stripe confirms a terminal failure
 * (or the Checkout Session is expired with no payable PI left).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { ASYNC_PAYMENT_HOLD_MS } from "@/lib/commerce/checkout-payment";
import {
  commitReservations,
  releaseReservations,
} from "@/lib/commerce/inventory";
import { getStripe } from "@/stripe";

export type ProcessingStripeSnapshot = {
  /** Could not load Stripe objects (network/auth). Do not release. */
  providerError: boolean;
  sessionStatus: string | null;
  sessionPaymentStatus: string | null;
  paymentIntentStatus: string | null;
  amountTotal: number | null;
  currency: string | null;
  paymentIntentId: string | null;
  sessionId: string | null;
};

export type ProcessingReconcileDecision =
  | { action: "mark_paid" }
  | { action: "release_failed"; reason: string }
  | { action: "extend_hold"; reason: string }
  | { action: "leave"; reason: string };

/** Pure decision — unit-tested. Never releases on providerError/unknown. */
export function decideProcessingReconciliation(
  snap: ProcessingStripeSnapshot
): ProcessingReconcileDecision {
  if (snap.providerError) {
    return { action: "leave", reason: "provider_error" };
  }

  if (snap.sessionPaymentStatus === "paid") {
    return { action: "mark_paid" };
  }

  if (snap.paymentIntentStatus === "succeeded") {
    return { action: "mark_paid" };
  }

  const pi = snap.paymentIntentStatus;
  if (
    pi === "canceled" ||
    pi === "cancelled" ||
    pi === "requires_payment_method"
  ) {
    // Card abandoned / canceled — safe to free stock once session is not open.
    if (
      snap.sessionStatus === "expired" ||
      snap.sessionStatus === "complete" ||
      snap.sessionStatus == null
    ) {
      return {
        action: "release_failed",
        reason: `pi_${pi ?? "none"}`,
      };
    }
  }

  if (snap.sessionStatus === "expired" && snap.sessionPaymentStatus !== "paid") {
    // Expired session with no successful PI — payment can no longer succeed via this session.
    if (!pi || pi === "canceled" || pi === "cancelled" || pi === "requires_payment_method") {
      return { action: "release_failed", reason: "session_expired" };
    }
    // PI still processing / requires_action / etc. — keep hold.
    return { action: "extend_hold", reason: `session_expired_pi_${pi}` };
  }

  // Still open / complete unpaid / processing / requires_action / unknown PI
  if (
    pi === "processing" ||
    pi === "requires_action" ||
    pi === "requires_confirmation" ||
    pi === "requires_capture" ||
    snap.sessionStatus === "open" ||
    snap.sessionStatus === "complete"
  ) {
    return { action: "extend_hold", reason: `in_flight_${pi ?? snap.sessionStatus}` };
  }

  // Fail closed: do not release when we cannot classify.
  return { action: "leave", reason: "unknown_state" };
}

async function loadStripeSnapshot(
  stripe: Stripe,
  sessionId: string | null,
  paymentIntentId: string | null
): Promise<ProcessingStripeSnapshot> {
  try {
    let session: Stripe.Checkout.Session | null = null;
    let pi: Stripe.PaymentIntent | null = null;

    if (sessionId) {
      session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["payment_intent"],
      });
      const expanded = session.payment_intent;
      if (expanded && typeof expanded !== "string") {
        pi = expanded;
      } else if (typeof expanded === "string") {
        pi = await stripe.paymentIntents.retrieve(expanded);
      }
    } else if (paymentIntentId) {
      pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    } else {
      return {
        providerError: false,
        sessionStatus: null,
        sessionPaymentStatus: null,
        paymentIntentStatus: null,
        amountTotal: null,
        currency: null,
        paymentIntentId: null,
        sessionId: null,
      };
    }

    return {
      providerError: false,
      sessionStatus: session?.status ?? null,
      sessionPaymentStatus: session?.payment_status ?? null,
      paymentIntentStatus: pi?.status ?? null,
      amountTotal:
        session?.amount_total ??
        (pi ? pi.amount_received || pi.amount : null),
      currency: session?.currency ?? pi?.currency ?? null,
      paymentIntentId: pi?.id ?? paymentIntentId,
      sessionId: session?.id ?? sessionId,
    };
  } catch (error) {
    console.error(
      "processing reconcile stripe",
      error instanceof Error ? error.message : "unknown"
    );
    return {
      providerError: true,
      sessionStatus: null,
      sessionPaymentStatus: null,
      paymentIntentStatus: null,
      amountTotal: null,
      currency: null,
      paymentIntentId,
      sessionId,
    };
  }
}

async function extendHold(
  supabase: SupabaseClient,
  orderId: string,
  holdUntil: string
) {
  await supabase
    .from("orders")
    .update({
      reservation_expires_at: holdUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .eq("payment_status", "processing");

  await supabase
    .from("inventory_reservations")
    .update({
      expires_at: holdUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("order_id", orderId)
    .eq("status", "active");
}

/**
 * Cron path: inspect processing orders whose reservation TTL has elapsed
 * (or is within the lookbehind window), ask Stripe, then mark paid / fail /
 * extend / leave. Never releases on provider errors.
 */
export async function reconcileProcessingPayments(
  supabase: SupabaseClient,
  limit = 25
): Promise<{
  inspected: number;
  markedPaid: number;
  released: number;
  extended: number;
  left: number;
}> {
  const stripe = getStripe();
  const stats = {
    inspected: 0,
    markedPaid: 0,
    released: 0,
    extended: 0,
    left: 0,
  };

  if (!stripe) {
    console.error("processing reconcile: stripe unavailable");
    return stats;
  }

  // Candidates: processing with expired (or nearly expired) reservation clock.
  const horizon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const { data: orders, error } = await supabase
    .from("orders")
    .select(
      "id, payment_status, total_cents, currency, stripe_checkout_session_id, stripe_payment_intent_id, reservation_expires_at"
    )
    .eq("payment_status", "processing")
    .or(
      `reservation_expires_at.is.null,reservation_expires_at.lte.${horizon}`
    )
    .order("reservation_expires_at", { ascending: true, nullsFirst: true })
    .limit(limit);

  if (error) {
    console.error("processing reconcile list", error.message);
    return stats;
  }

  for (const order of orders ?? []) {
    stats.inspected += 1;
    const snap = await loadStripeSnapshot(
      stripe,
      order.stripe_checkout_session_id,
      order.stripe_payment_intent_id
    );
    const decision = decideProcessingReconciliation(snap);

    if (decision.action === "mark_paid") {
      if (snap.amountTotal == null || snap.amountTotal !== order.total_cents) {
        console.error("processing reconcile amount mismatch", {
          orderId: order.id,
          expected: order.total_cents,
          got: snap.amountTotal,
        });
        stats.left += 1;
        continue;
      }
      if (
        !snap.currency ||
        snap.currency.toLowerCase() !== (order.currency ?? "eur").toLowerCase()
      ) {
        console.error("processing reconcile currency mismatch", order.id);
        stats.left += 1;
        continue;
      }

      const { data: updated, error: upErr } = await supabase
        .from("orders")
        .update({
          payment_status: "paid",
          paid_at: new Date().toISOString(),
          stripe_payment_intent_id:
            snap.paymentIntentId ?? order.stripe_payment_intent_id,
          stripe_checkout_session_id:
            snap.sessionId ?? order.stripe_checkout_session_id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("payment_status", "processing")
        .select("id")
        .maybeSingle();

      if (upErr) {
        console.error("processing reconcile mark paid", upErr.message);
        stats.left += 1;
        continue;
      }

      await commitReservations(supabase, order.id);

      if (updated) {
        // Enqueue notifications the same way as the webhook path.
        try {
          const { enqueueOrderEmail, enqueueMerchantOrderEmail } = await import(
            "@/lib/commerce/email"
          );
          const { enqueueOrderPaidPushJobs } = await import(
            "@/lib/commerce/admin-push"
          );
          const { data: full } = await supabase
            .from("orders")
            .select(
              "id, order_number, email, full_name, phone, notes, fulfillment, subtotal_cents, shipping_cents, tax_cents, vat_rate_bps, vat_included_cents, net_cents, total_cents, tracking_url, shipping_address, shipping_service_label, user_id, paid_at, created_at"
            )
            .eq("id", order.id)
            .maybeSingle();
          const { data: items } = await supabase
            .from("order_items")
            .select(
              "product_name, brand, volume_label, quantity, unit_cents, line_cents, image_src"
            )
            .eq("order_id", order.id);

          if (full) {
            const ctx = {
              orderId: full.id,
              orderNumber: full.order_number,
              email: full.email,
              fullName: full.full_name,
              phone: full.phone,
              notes: full.notes,
              fulfillment: full.fulfillment,
              shippingServiceLabel: full.shipping_service_label ?? null,
              subtotalCents: full.subtotal_cents,
              shippingCents: full.shipping_cents,
              taxCents: full.tax_cents ?? 0,
              vatRateBps: full.vat_rate_bps ?? null,
              vatIncludedCents: full.vat_included_cents ?? null,
              totalCents: full.total_cents,
              trackingUrl: full.tracking_url,
              shippingAddress: full.shipping_address,
              userId: full.user_id,
              paidAt: full.paid_at,
              createdAt: full.created_at,
              items: items ?? [],
            };
            await enqueueOrderEmail(supabase, "order_paid", ctx).catch(() => {});
            await enqueueMerchantOrderEmail(supabase, ctx).catch(() => {});
            await enqueueOrderPaidPushJobs(supabase, ctx).catch(() => {});
          }
        } catch (error) {
          console.error(
            "processing reconcile enqueue",
            error instanceof Error ? error.message : "unknown"
          );
        }
      }
      stats.markedPaid += 1;
      continue;
    }

    if (decision.action === "release_failed") {
      const { data: updated } = await supabase
        .from("orders")
        .update({
          payment_status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id)
        .eq("payment_status", "processing")
        .select("id")
        .maybeSingle();

      if (updated) {
        await releaseReservations(supabase, order.id, "release");
        stats.released += 1;
      } else {
        stats.left += 1;
      }
      continue;
    }

    if (decision.action === "extend_hold") {
      const holdUntil = new Date(Date.now() + ASYNC_PAYMENT_HOLD_MS).toISOString();
      await extendHold(supabase, order.id, holdUntil);
      stats.extended += 1;
      continue;
    }

    stats.left += 1;
  }

  return stats;
}
