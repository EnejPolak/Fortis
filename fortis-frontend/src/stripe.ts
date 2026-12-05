import Stripe from "stripe";

let stripe: Stripe | null | undefined;

export function getStripe(): Stripe | null {
  if (stripe !== undefined) return stripe;
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key || key.includes("...")) {
    stripe = null;
    return stripe;
  }
  stripe = new Stripe(key, {
    apiVersion: "2026-11-18.endive",
    typescript: true,
  });
  return stripe;
}

export type StripeKeyMode = "test" | "live" | "missing" | "unknown";

/** Mode only. Never log or return the key itself. */
export function stripeKeyMode(key: string | undefined | null): StripeKeyMode {
  const value = key?.trim() ?? "";
  if (!value || value.includes("...")) return "missing";
  if (/^(sk|rk|pk)_test_/.test(value)) return "test";
  if (/^(sk|rk|pk)_live_/.test(value)) return "live";
  return "unknown";
}

export function isStripeConfigured(): boolean {
  return getStripe() != null;
}

export function isStripeTestMode(): boolean {
  return stripeKeyMode(process.env.STRIPE_SECRET_KEY) === "test";
}

/**
 * Checkout may start only when the secret and publishable keys are both
 * present and in the same Stripe mode. The boolean is safe to send to the client.
 */
export function stripeCheckoutCredentials(): {
  configured: boolean;
  aligned: boolean;
  testMode: boolean;
} {
  const secretMode = stripeKeyMode(process.env.STRIPE_SECRET_KEY);
  const publishableMode = stripeKeyMode(
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  );
  const aligned =
    (secretMode === "test" || secretMode === "live") &&
    secretMode === publishableMode;
  return {
    aligned,
    configured: aligned && isStripeConfigured(),
    testMode: aligned && secretMode === "test",
  };
}
