import { z } from "zod";

/**
 * Checkout Session reuse for the on-site Payment Element.
 * Prices never enter this snapshot — the server compares its own totals.
 */

const addressSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  line1: z.string().trim().min(2).max(160),
  line2: z.string().trim().max(160).optional().or(z.literal("")),
  city: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().min(3).max(20),
  country: z.string().trim().length(2).default("SI"),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
});

export const checkoutRequestSchema = z.object({
  email: z.string().trim().email().max(200),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  fulfillment: z.enum(["pickup", "delivery"]),
  shippingAddress: addressSchema.optional(),
  billingSameAsShipping: z.boolean().default(true),
  billingAddress: addressSchema.optional(),
  /** Must be true before creating a payable session. */
  termsAccepted: z.literal(true),
  /** Published CONSUMER_TERMS_VERSION the shopper saw. */
  termsVersion: z.string().trim().min(8).max(32),
  lines: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(50),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;

export function commercialSnapshot(input: {
  fulfillment: string;
  totalCents: number;
  lines: Array<{ variantId: string; quantity: number }>;
}): string {
  const linesKey = [...input.lines]
    .map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
    }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId))
    .map((line) => `${line.variantId}:${line.quantity}`)
    .join(",");
  return `${input.fulfillment}|${input.totalCents}|${linesKey}`;
}

export type SessionPhase = "open" | "complete" | "expired" | "missing";

export type ReuseDecision =
  | { action: "reuse" }
  | { action: "replace" }
  | { action: "paid" }
  | { action: "processing" }
  | { action: "consumed" }
  | { action: "blocked_processing" };

/**
 * Whether an existing pending checkout can be reused.
 * A return URL or a client-claimed paid flag is not an input — it cannot decide this.
 */
export function decideCheckoutReuse(input: {
  paymentStatus: string;
  sessionStatus: SessionPhase;
  stripePaymentStatus: string | null;
  uiMode: string | null;
  hasClientSecret: boolean;
  storedSnapshot: string | null;
  nextSnapshot: string;
}): ReuseDecision {
  const same = input.storedSnapshot != null && input.storedSnapshot === input.nextSnapshot;
  const paid =
    input.paymentStatus === "paid" || input.stripePaymentStatus === "paid";

  if (paid && same) return { action: "paid" };
  if (paid) return { action: "consumed" };

  // Async/delayed payment hold — never replace or release while processing.
  if (input.paymentStatus === "processing") {
    return same ? { action: "processing" } : { action: "blocked_processing" };
  }

  if (input.sessionStatus === "complete") {
    return same ? { action: "processing" } : { action: "blocked_processing" };
  }

  const retryable =
    input.paymentStatus === "pending" || input.paymentStatus === "failed";
  if (
    input.sessionStatus === "open" &&
    input.uiMode === "elements" &&
    input.hasClientSecret &&
    same &&
    retryable
  ) {
    return { action: "reuse" };
  }

  return { action: "replace" };
}

/** Late expire/fail events must not demote a paid order.
 *  `processing` (async payment in flight) is only cleared by fail — never by expire alone,
 *  so cleanup cannot release stock while Stripe still may succeed. */
export function paymentStatusAfterTerminalEvent(
  current: string,
  event: "expire" | "fail"
): string {
  if (current === "paid") return "paid";
  if (current === "processing") {
    return event === "fail" ? "failed" : "processing";
  }
  if (current !== "pending") return current;
  return event === "expire" ? "cancelled" : "failed";
}

/** Reservation hold while delayed/async Stripe methods settle. */
export const ASYNC_PAYMENT_HOLD_MS = 1000 * 60 * 60 * 24 * 10; // 10 days

export type ConfirmationView = "checking" | "paid" | "failed" | "cancelled" | "unknown";

/** Server payment status only. A success URL cannot promote this. */
export function confirmationView(
  paymentStatus: string | null | undefined
): ConfirmationView {
  if (paymentStatus === "paid") return "paid";
  if (paymentStatus == null || paymentStatus === "pending") return "checking";
  if (paymentStatus === "failed") return "failed";
  if (paymentStatus === "cancelled") return "cancelled";
  return "unknown";
}

/** Drop secrets and card numbers from a Stripe.js error before logging it. */
export function sanitizeCheckoutDiagnostic(error: unknown): string {
  const message =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : error &&
            typeof error === "object" &&
            "message" in error &&
            typeof error.message === "string"
          ? error.message
          : "";
  return message
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]+/g, "[redacted]")
    .replace(/\b(?:whsec|cs|pi|seti|ek)_(?:live|test)?_?[A-Za-z0-9]+/g, "[redacted]")
    .replace(/\b\d{12,19}\b/g, "[redacted]")
    .slice(0, 240);
}

export function slovenianConfirmError(error: {
  message?: string;
  code?: string | null;
  paymentFailed?: { declineCode?: string | null };
}): string {
  if (error.code == null) {
    const trimmed = (error.message ?? "").trim();
    if (
      !trimmed ||
      /incomplete|required|card number|security code|expiry|expiration|postal/i.test(trimmed)
    ) {
      return "Vnesite podatke za plačilo.";
    }
    return trimmed.slice(0, 240);
  }
  const decline = error.paymentFailed?.declineCode ?? null;
  if (error.code === "paymentFailed" || decline) {
    if (decline === "insufficient_funds") return "Kartica nima dovolj sredstev.";
    if (decline === "expired_card") return "Kartica je potekla.";
    if (decline === "incorrect_cvc" || decline === "invalid_cvc") {
      return "Varnostna koda ni pravilna.";
    }
    if (
      decline === "authentication_required" ||
      decline === "authentication_failure" ||
      decline === "card_declined"
    ) {
      return "Plačilo je bilo zavrnjeno. Preverite podatke ali poskusite z drugo kartico.";
    }
    return "Plačilo je bilo zavrnjeno. Preverite podatke ali poskusite z drugo kartico.";
  }
  return "Plačila ni bilo mogoče dokončati. Preverite podatke in poskusite znova.";
}
