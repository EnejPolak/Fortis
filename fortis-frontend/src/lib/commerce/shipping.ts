/**
 * Fulfillment + flat-rate Pošta Slovenije delivery.
 * Pickup is always free. Delivery is a fixed SI domestic rate and requires
 * explicit activation (env gate + admin service flags).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { ATELIER_ADDRESS_LINE } from "@/lib/commerce/atelier";
import { isStripeTestMode } from "@/stripe";

export type FulfillmentMethod = "pickup" | "delivery";

export type FulfillmentOption = {
  id: FulfillmentMethod;
  label: string;
  description: string;
  cents: number;
  available: boolean;
  unavailableReason?: string;
  serviceId?: string | null;
};

export type ShippingLine = {
  variantId: string;
  quantity: number;
};

export type ShippingQuoteOk = {
  ok: true;
  serviceId: string;
  label: string;
  description: string;
  cents: number;
  weightGrams: number | null;
  packagingGrams: number | null;
  countryCode: string;
};

export type ShippingQuoteErr = {
  ok: false;
  error: string;
  code:
    | "DISABLED"
    | "UNSUPPORTED_COUNTRY"
    | "NOT_CONFIGURED"
    | "EMPTY";
};

export type ShippingQuote = ShippingQuoteOk | ShippingQuoteErr;

export type ShippingSnapshot = {
  serviceId: string;
  label: string;
  cents: number;
  weightGrams: number | null;
  packagingGrams: number | null;
  countryCode: string;
};

export const POSTA_SI_SERVICE_ID = "posta_si_domestic";
/** Flat domestic parcel rate — Pošta Slovenije within Slovenia. */
export const POSTA_SI_DOMESTIC_FLAT_CENTS = 490;

const POSTA_SI_LABEL = "Pošta Slovenije";
const POSTA_SI_DESCRIPTION = "Dostava na naslov po Sloveniji";

/** Live delivery requires explicit env — separate from admin `enabled`. */
export function isLiveDeliveryGateOpen(): boolean {
  return process.env.SHIPPING_DELIVERY_ENABLED?.trim() === "true";
}

export function getPickupOption(): FulfillmentOption {
  return {
    id: "pickup",
    label: "Osebni prevzem",
    description: ATELIER_ADDRESS_LINE,
    cents: 0,
    available: true,
    serviceId: null,
  };
}

export function getDeliveryOptionShell(available: boolean): FulfillmentOption {
  return {
    id: "delivery",
    label: POSTA_SI_LABEL,
    description: available
      ? POSTA_SI_DESCRIPTION
      : "Dostava bo na voljo kmalu.",
    cents: POSTA_SI_DOMESTIC_FLAT_CENTS,
    available,
    unavailableReason: available ? undefined : "Dostava bo na voljo kmalu.",
    serviceId: POSTA_SI_SERVICE_ID,
  };
}

/**
 * Sync UI shell. Actual availability comes from the server quote.
 */
export function getFulfillmentOptions(): FulfillmentOption[] {
  return [getPickupOption(), getDeliveryOptionShell(false)];
}

export function getFulfillmentOption(
  id: FulfillmentMethod
): FulfillmentOption | null {
  return getFulfillmentOptions().find((o) => o.id === id) ?? null;
}

function normalizeCountry(country: string | null | undefined): string {
  return (country ?? "SI").trim().toUpperCase() || "SI";
}

/**
 * Server-authoritative delivery quote (flat rate).
 * Never trusts client-submitted shipping amounts.
 */
export async function quoteDeliveryShipping(
  supabase: SupabaseClient,
  lines: ShippingLine[],
  country: string | null | undefined
): Promise<ShippingQuote> {
  if (!lines.length) {
    return { ok: false, code: "EMPTY", error: "Košarica je prazna." };
  }

  const countryCode = normalizeCountry(country);
  if (countryCode !== "SI") {
    return {
      ok: false,
      code: "UNSUPPORTED_COUNTRY",
      error: "Dostava je na voljo samo v Sloveniji.",
    };
  }

  const { data: service } = await supabase
    .from("shipping_services")
    .select(
      "id, label, description, country_code, enabled, enabled_in_test, effective_at"
    )
    .eq("id", POSTA_SI_SERVICE_ID)
    .maybeSingle();

  if (!service) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error: "Dostavna storitev ni nastavljena.",
    };
  }

  if (normalizeCountry(service.country_code) !== "SI") {
    return {
      ok: false,
      code: "UNSUPPORTED_COUNTRY",
      error: "Dostava je na voljo samo v Sloveniji.",
    };
  }

  const testMode = isStripeTestMode();
  const liveOk = isLiveDeliveryGateOpen() && service.enabled === true;
  const testOk = testMode && service.enabled_in_test === true;
  if (!liveOk && !testOk) {
    return {
      ok: false,
      code: "DISABLED",
      error: "Dostava trenutno ni na voljo.",
    };
  }

  if (
    service.effective_at &&
    new Date(service.effective_at).getTime() > Date.now()
  ) {
    return {
      ok: false,
      code: "DISABLED",
      error: "Dostava še ni aktivna.",
    };
  }

  return {
    ok: true,
    serviceId: service.id,
    label: POSTA_SI_LABEL,
    description: POSTA_SI_DESCRIPTION,
    cents: POSTA_SI_DOMESTIC_FLAT_CENTS,
    weightGrams: null,
    packagingGrams: null,
    countryCode: "SI",
  };
}

export function shippingSnapshotFromQuote(quote: ShippingQuoteOk): ShippingSnapshot {
  return {
    serviceId: quote.serviceId,
    label: quote.label,
    cents: quote.cents,
    weightGrams: quote.weightGrams,
    packagingGrams: quote.packagingGrams,
    countryCode: quote.countryCode,
  };
}

/**
 * Resolve pickup (free) or delivery quote for checkout session creation.
 */
export async function resolveCheckoutFulfillment(
  supabase: SupabaseClient,
  method: FulfillmentMethod,
  lines: ShippingLine[],
  country: string | null | undefined
): Promise<
  | {
      ok: true;
      method: FulfillmentMethod;
      label: string;
      shippingCents: number;
      snapshot: ShippingSnapshot | null;
    }
  | { ok: false; error: string }
> {
  if (method === "pickup") {
    const pickup = getPickupOption();
    return {
      ok: true,
      method: "pickup",
      label: pickup.label,
      shippingCents: 0,
      snapshot: null,
    };
  }

  const quote = await quoteDeliveryShipping(supabase, lines, country);
  if (!quote.ok) {
    return { ok: false, error: quote.error };
  }

  return {
    ok: true,
    method: "delivery",
    label: quote.label,
    shippingCents: quote.cents,
    snapshot: shippingSnapshotFromQuote(quote),
  };
}
