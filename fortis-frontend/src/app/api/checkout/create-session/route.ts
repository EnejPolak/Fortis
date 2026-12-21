import { createHash } from "crypto";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { resolveCheckoutFulfillment } from "@/lib/commerce/shipping";
import { validateCartLines } from "@/lib/commerce/validate-cart";
import {
  checkoutRequestSchema,
  commercialSnapshot,
  decideCheckoutReuse,
  type CheckoutRequest,
  type SessionPhase,
} from "@/lib/commerce/checkout-payment";
import {
  createGuestAccessToken,
  createOrderNumber,
  hashToken,
} from "@/lib/commerce/order-number";
import {
  releaseReservations,
  reservationExpiresAt,
  reserveStockForOrder,
} from "@/lib/commerce/inventory";
import {
  checkoutOwnerPrincipal,
  getReservationCreditsForCheckoutKey,
  getReservationCreditsForUser,
  mergeReservationCredits,
} from "@/lib/commerce/reservation-credits";
import { enforceRateLimit } from "@/lib/commerce/rate-limit";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { getStripe, stripeCheckoutCredentials } from "@/stripe";
import { getCheckoutReturnBase } from "@/lib/auth/app-origin";
import { CONSUMER_TERMS_VERSION } from "@/lib/commerce/legal-versions";
import { breakdownInclusiveGross } from "@/lib/commerce/vat";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  productSlugsForOrder,
  safeRevalidateStorefrontStock,
} from "@/lib/catalog/revalidate-catalog";

const GUEST_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30;
/** Stable dashboard label. Suffix is 8 letters, shared by this integration. */
const INTEGRATION_IDENTIFIER = "fortis_elements_mkrqplwd";

type Admin = NonNullable<ReturnType<typeof getServiceSupabase>>;

function stripeIdempotencyKey(clientKey: string, snapshot: string) {
  const hash = createHash("sha256").update(snapshot).digest("hex").slice(0, 16);
  return `fortis_elements_${clientKey}_${hash}`.slice(0, 255);
}

function sessionPhase(status: string | null | undefined): SessionPhase {
  if (status === "open" || status === "complete" || status === "expired") {
    return status;
  }
  return "missing";
}

function checkoutExpiresAt(reserveExpires: Date): number {
  const nowSec = Math.floor(Date.now() / 1000);
  const reserveSec = Math.floor(reserveExpires.getTime() / 1000);
  const min = nowSec + 31 * 60;
  const max = nowSec + 24 * 60 * 60 - 60;
  return Math.min(Math.max(reserveSec, min), max);
}

async function expireIfPayable(
  stripe: Stripe,
  session: Stripe.Checkout.Session | null
): Promise<"expired" | "completed" | "still_open"> {
  if (!session || session.status === "expired") return "expired";
  if (session.status === "complete" || session.payment_status === "paid") {
    return "completed";
  }
  try {
    const expired = await stripe.checkout.sessions.expire(session.id);
    if (expired.status === "complete" || expired.payment_status === "paid") {
      return "completed";
    }
    return "expired";
  } catch {
    const again = await stripe.checkout.sessions.retrieve(session.id).catch(() => null);
    if (!again) return "still_open";
    if (again.status === "complete" || again.payment_status === "paid") return "completed";
    if (again.status === "expired") return "expired";
    return "still_open";
  }
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const supabaseAdmin = getServiceSupabase();
  const credentials = stripeCheckoutCredentials();

  const originGate = assertSameOriginMutation(request);
  if (!originGate.ok) {
    return NextResponse.json(
      {
        error: originGate.error,
        code: "ORIGIN_REJECTED",
        ...(originGate.debug ? { debug: originGate.debug } : {}),
      },
      { status: originGate.status }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const limited = await enforceRateLimit(`checkout:${ip}`, {
    limit: 20,
    windowMs: 60_000,
    distributed: true,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Preveč poskusov. Poskusite znova čez trenutek." },
      {
        status: 429,
        headers: { "Retry-After": String(limited.retryAfterSec) },
      }
    );
  }

  if (!stripe || !supabaseAdmin || !credentials.configured) {
    return NextResponse.json(
      {
        error: credentials.aligned
          ? "Blagajna še ni v celoti konfigurirana. Manjkajo Stripe ali Supabase poverilnice."
          : "Plačilna konfiguracija ni usklajena. Plačilo trenutno ni na voljo.",
      },
      { status: 503 }
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljaven zahtevek." }, { status: 400 });
  }

  const parsed = checkoutRequestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Preverite vnesene podatke.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.termsVersion !== CONSUMER_TERMS_VERSION) {
    return NextResponse.json(
      {
        error:
          "Pogoji poslovanja so se posodobili. Osvežite stran in jih znova sprejmite.",
        code: "TERMS_VERSION_MISMATCH",
      },
      { status: 409 }
    );
  }

  const idempotencyKey =
    data.idempotencyKey?.trim() ||
    request.headers.get("idempotency-key")?.trim() ||
    null;

  if (data.fulfillment === "delivery" && !data.shippingAddress) {
    return NextResponse.json(
      { error: "Za dostavo je potreben naslov." },
      { status: 400 }
    );
  }

  const userClient = await createServerSupabase();
  const {
    data: { user },
  } = userClient ? await userClient.auth.getUser() : { data: { user: null } };

  // Credit this shopper's active holds so validate does not treat their own
  // unpaid reservation as sold-out global availability.
  const reservationCredits = mergeReservationCredits(
    user?.id
      ? await getReservationCreditsForUser(supabaseAdmin, user.id)
      : {},
    idempotencyKey
      ? await getReservationCreditsForCheckoutKey(supabaseAdmin, idempotencyKey, {
          userId: user?.id ?? null,
          email: data.email,
        })
      : {}
  );

  const validated = await validateCartLines(data.lines, { reservationCredits });
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error, fieldErrors: validated.fieldErrors },
      { status: 409 }
    );
  }

  const country =
    data.fulfillment === "delivery"
      ? data.shippingAddress?.country ?? "SI"
      : "SI";

  const fulfillment = await resolveCheckoutFulfillment(
    supabaseAdmin,
    data.fulfillment,
    validated.lines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
    })),
    country
  );

  if (!fulfillment.ok) {
    return NextResponse.json({ error: fulfillment.error }, { status: 400 });
  }

  // Ignore any client-implied shipping amount — server quote only.
  const shippingCents = fulfillment.shippingCents;
  const subtotalCents = validated.subtotalCents;
  // Retail prices are VAT-inclusive. tax_cents stays additive (0); included VAT
  // is extracted into vat_* snapshot fields and must not inflate the Stripe total.
  const taxCents = 0;
  const totalCents = subtotalCents + shippingCents + taxCents;
  const vat = breakdownInclusiveGross({
    subtotalCents,
    shippingCents,
  });
  const snapshot = commercialSnapshot({
    fulfillment: data.fulfillment,
    totalCents,
    lines: validated.lines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
    })),
  });

  if (idempotencyKey) {
    const existing = await resolveExistingCheckout({
      stripe,
      supabaseAdmin,
      idempotencyKey,
      snapshot,
      data,
      userId: user?.id ?? null,
    });
    if (existing) return existing;
  }

  return createElementsCheckout({
    stripe,
    supabaseAdmin,
    data,
    idempotencyKey,
    snapshot,
    userId: user?.id ?? null,
    validated,
    shippingCents,
    subtotalCents,
    taxCents,
    totalCents,
    vatRateBps: vat.rateBps,
    vatIncludedCents: vat.vatIncludedCents,
    netCents: vat.netCents,
    fulfillmentLabel: fulfillment.label,
    shippingSnapshot: fulfillment.snapshot,
    requestOrigin: request.headers.get("origin"),
  });
}

async function resolveExistingCheckout(args: {
  stripe: Stripe;
  supabaseAdmin: Admin;
  idempotencyKey: string;
  snapshot: string;
  data: {
    email: string;
    fullName: string;
    phone?: string;
    fulfillment: "pickup" | "delivery";
    shippingAddress?: {
      fullName: string;
      line1: string;
      line2?: string;
      city: string;
      postalCode: string;
      country: string;
      phone?: string;
    };
    billingSameAsShipping: boolean;
    billingAddress?: {
      fullName: string;
      line1: string;
      line2?: string;
      city: string;
      postalCode: string;
      country: string;
      phone?: string;
    };
  };
  userId: string | null;
}): Promise<NextResponse | null> {
  const { stripe, supabaseAdmin, idempotencyKey, snapshot, data, userId } = args;
  const { data: existingKey } = await supabaseAdmin
    .from("checkout_idempotency_keys")
    .select("order_id, stripe_checkout_session_id, owner_principal")
    .eq("key", idempotencyKey)
    .maybeSingle();

  if (!existingKey?.order_id) return null;

  const principal = checkoutOwnerPrincipal({
    userId,
    email: data.email,
  });
  // Prefer durable owner_principal; fall back to order identity for older rows.
  if (
    existingKey.owner_principal &&
    existingKey.owner_principal !== principal
  ) {
    return NextResponse.json(
      {
        error: "Ta blagajna pripada drugi seji. Začni znova.",
        code: "CHECKOUT_OWNERSHIP",
      },
      { status: 403 }
    );
  }

  const { data: order } = await supabaseAdmin
    .from("orders")
    .select(
      "id, order_number, payment_status, total_cents, fulfillment, stripe_checkout_session_id, user_id, email"
    )
    .eq("id", existingKey.order_id)
    .maybeSingle();

  if (!order) return null;

  const orderEmail = String(order.email ?? "").trim().toLowerCase();
  const requestEmail = data.email.trim().toLowerCase();
  if (order.user_id) {
    if (!userId || userId !== order.user_id) {
      return NextResponse.json(
        {
          error: "Ta blagajna pripada drugemu računu. Začni znova.",
          code: "CHECKOUT_OWNERSHIP",
        },
        { status: 403 }
      );
    }
  } else if (orderEmail && orderEmail !== requestEmail) {
    return NextResponse.json(
      {
        error: "Ta blagajna pripada drugi seji. Začni znova.",
        code: "CHECKOUT_OWNERSHIP",
      },
      { status: 403 }
    );
  }

  const { data: items } = await supabaseAdmin
    .from("order_items")
    .select("variant_id, quantity")
    .eq("order_id", order.id);

  const storedSnapshot = commercialSnapshot({
    fulfillment: order.fulfillment,
    totalCents: order.total_cents,
    lines: (items ?? []).map((item) => ({
      variantId: item.variant_id,
      quantity: item.quantity,
    })),
  });

  let session: Stripe.Checkout.Session | null = null;
  const sessionId = order.stripe_checkout_session_id || existingKey.stripe_checkout_session_id;
  if (sessionId) {
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch {
      session = null;
    }
  }

  const decision = decideCheckoutReuse({
    paymentStatus: order.payment_status,
    sessionStatus: sessionPhase(session?.status),
    stripePaymentStatus: session?.payment_status ?? null,
    uiMode: session?.ui_mode ?? null,
    hasClientSecret: Boolean(session?.client_secret),
    storedSnapshot,
    nextSnapshot: snapshot,
  });

  if (decision.action === "paid" || decision.action === "processing") {
    return NextResponse.json({
      orderNumber: order.order_number,
      testMode: stripeCheckoutCredentials().testMode,
      idempotent: true,
      paymentState: decision.action === "paid" ? "paid" : "processing",
    });
  }

  if (decision.action === "consumed") {
    return NextResponse.json(
      {
        error: "Prejšnje naročilo je že plačano. Za novo naročilo nadaljujte znova.",
        code: "CHECKOUT_CONSUMED",
      },
      { status: 409 }
    );
  }

  if (decision.action === "blocked_processing") {
    return NextResponse.json(
      {
        error:
          "Prejšnje plačilo je še v obdelavi. Počakajte na potrditev, preden spremenite naročilo.",
        code: "PAYMENT_PROCESSING",
      },
      { status: 409 }
    );
  }

  if (decision.action === "reuse" && session?.client_secret) {
    const shippingAddress =
      data.fulfillment === "delivery" ? data.shippingAddress ?? null : null;
    const billingAddress =
      data.billingSameAsShipping !== false
        ? shippingAddress
        : data.billingAddress ?? shippingAddress;
    // Same principal only — never reassign user_id to a different account.
    await supabaseAdmin
      .from("orders")
      .update({
        email: data.email.toLowerCase(),
        full_name: data.fullName,
        phone: data.phone || null,
        shipping_address: shippingAddress,
        billing_address: billingAddress,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .neq("payment_status", "paid");
    // Backfill owner_principal on legacy keys.
    if (!existingKey.owner_principal) {
      await supabaseAdmin
        .from("checkout_idempotency_keys")
        .update({ owner_principal: principal })
        .eq("key", idempotencyKey);
    }
    return NextResponse.json({
      clientSecret: session.client_secret,
      orderNumber: order.order_number,
      testMode: stripeCheckoutCredentials().testMode,
      idempotent: true,
      paymentState: "open",
    });
  }

  const expired = await expireIfPayable(stripe, session);
  if (expired === "completed") {
    return NextResponse.json({
      orderNumber: order.order_number,
      testMode: stripeCheckoutCredentials().testMode,
      idempotent: true,
      paymentState: session?.payment_status === "paid" ? "paid" : "processing",
    });
  }
  if (expired === "still_open") {
    return NextResponse.json(
      { error: "Prejšnje plačilne seje ni bilo mogoče zapreti. Poskusite znova." },
      { status: 409 }
    );
  }

  const { data: fresh } = await supabaseAdmin
    .from("orders")
    .select("payment_status")
    .eq("id", order.id)
    .maybeSingle();
  if (fresh?.payment_status === "paid") {
    return NextResponse.json({
      orderNumber: order.order_number,
      testMode: stripeCheckoutCredentials().testMode,
      idempotent: true,
      paymentState: "paid",
    });
  }
  if (fresh?.payment_status === "processing") {
    return NextResponse.json({
      orderNumber: order.order_number,
      testMode: stripeCheckoutCredentials().testMode,
      idempotent: true,
      paymentState: "processing",
    });
  }

  await releaseReservations(supabaseAdmin, order.id, "release");
  safeRevalidateStorefrontStock(await productSlugsForOrder(order.id));
  await supabaseAdmin
    .from("orders")
    .update({
      checkout_idempotency_key: null,
      payment_status:
        fresh?.payment_status === "pending" ? "cancelled" : fresh?.payment_status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id)
    .eq("payment_status", "pending");

  return null;
}

async function createElementsCheckout(args: {
  stripe: Stripe;
  supabaseAdmin: Admin;
  data: CheckoutRequest;
  idempotencyKey: string | null;
  snapshot: string;
  userId: string | null;
  validated: {
    lines: Array<{
      variantId: string;
      slug: string;
      productName: string;
      brand: string;
      volumeLabel: string;
      imageSrc: string;
      sku: string | null;
      quantity: number;
      unitCents: number;
      lineCents: number;
    }>;
  };
  shippingCents: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  vatRateBps: number;
  vatIncludedCents: number;
  netCents: number;
  fulfillmentLabel: string;
  shippingSnapshot: {
    serviceId: string;
    label: string;
    cents: number;
    weightGrams: number | null;
    packagingGrams: number | null;
    countryCode: string;
  } | null;
  requestOrigin?: string | null;
}) {
  const {
    stripe,
    supabaseAdmin,
    data,
    idempotencyKey,
    snapshot,
    userId,
    validated,
    shippingCents,
    subtotalCents,
    taxCents,
    totalCents,
    vatRateBps,
    vatIncludedCents,
    netCents,
    fulfillmentLabel,
    shippingSnapshot,
    requestOrigin,
  } = args;

  const orderNumber = createOrderNumber();
  const guestToken = createGuestAccessToken();
  const guestTokenHash = await hashToken(guestToken);
  const guestExpires = new Date(Date.now() + GUEST_TOKEN_TTL_MS);
  const reserveExpires = reservationExpiresAt();

  const shippingAddress =
    data.fulfillment === "delivery" ? data.shippingAddress ?? null : null;
  const billingAddress =
    data.billingSameAsShipping !== false
      ? shippingAddress
      : data.billingAddress ?? shippingAddress;

  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .insert({
      order_number: orderNumber,
      user_id: userId,
      email: data.email.toLowerCase(),
      full_name: data.fullName,
      phone: data.phone || null,
      fulfillment: data.fulfillment,
      shipping_address: shippingAddress,
      billing_address: billingAddress,
      subtotal_cents: subtotalCents,
      shipping_cents: shippingCents,
      tax_cents: taxCents,
      total_cents: totalCents,
      vat_rate_bps: vatRateBps,
      vat_included_cents: vatIncludedCents,
      net_cents: netCents,
      currency: "eur",
      payment_status: "pending",
      fulfillment_status: "unfulfilled",
      shipping_service_id: shippingSnapshot?.serviceId ?? null,
      shipping_service_label: shippingSnapshot?.label ?? null,
      shipping_weight_grams: shippingSnapshot?.weightGrams ?? null,
      shipping_snapshot: shippingSnapshot,
      guest_access_token_hash: guestTokenHash,
      guest_access_token_expires_at: guestExpires.toISOString(),
      checkout_idempotency_key: idempotencyKey,
      reservation_expires_at: reserveExpires.toISOString(),
      terms_version: data.termsVersion,
      terms_accepted_at: new Date().toISOString(),
    })
    .select("id, order_number")
    .single();

  if (orderError || !order) {
    if (orderError?.code === "23505" && idempotencyKey) {
      return NextResponse.json(
        { error: "Zahtevek se že obdeluje. Poskusite znova čez trenutek." },
        { status: 409 }
      );
    }
    console.error("order insert failed", orderError?.message);
    return NextResponse.json(
      { error: "Naročila ni bilo mogoče ustvariti. Poskusite znova." },
      { status: 500 }
    );
  }

  const itemRows = validated.lines.map((line) => ({
    order_id: order.id,
    variant_id: line.variantId,
    slug: line.slug,
    product_name: line.productName,
    brand: line.brand,
    volume_label: line.volumeLabel,
    image_src: line.imageSrc,
    sku: line.sku,
    quantity: line.quantity,
    unit_cents: line.unitCents,
    line_cents: line.lineCents,
    currency: "eur",
  }));

  const { error: itemsError } = await supabaseAdmin.from("order_items").insert(itemRows);
  if (itemsError) {
    await supabaseAdmin.from("orders").delete().eq("id", order.id);
    console.error("order items insert failed", itemsError.message);
    return NextResponse.json(
      { error: "Naročila ni bilo mogoče ustvariti. Poskusite znova." },
      { status: 500 }
    );
  }

  const reserved = await reserveStockForOrder(
    supabaseAdmin,
    order.id,
    validated.lines.map((line) => ({
      variantId: line.variantId,
      quantity: line.quantity,
    })),
    reserveExpires
  );

  if (!reserved.ok) {
    await supabaseAdmin.from("orders").delete().eq("id", order.id);
    return NextResponse.json(
      { error: reserved.error, code: reserved.code ?? "INSUFFICIENT_STOCK" },
      { status: 409 }
    );
  }

  safeRevalidateStorefrontStock(validated.lines.map((line) => line.slug));

  if (idempotencyKey) {
    await supabaseAdmin.from("checkout_idempotency_keys").upsert({
      key: idempotencyKey,
      order_id: order.id,
      stripe_checkout_session_id: null,
      owner_principal: checkoutOwnerPrincipal({
        userId,
        email: data.email,
      }),
    });
  }

  // Prefer the browser Origin on local/dev so return_url is not the production
  // domain when NEXT_PUBLIC_SITE_URL is set to www.fortisniche.com for SEO.
  const base = getCheckoutReturnBase(requestOrigin);
  const returnUrl = `${base}/narocilo/potrditev?order=${encodeURIComponent(order.order_number)}&token=${encodeURIComponent(guestToken)}&session_id={CHECKOUT_SESSION_ID}`;

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        ui_mode: "elements",
        locale: "sl",
        client_reference_id: order.id,
        integration_identifier: INTEGRATION_IDENTIFIER,
        return_url: returnUrl,
        expires_at: checkoutExpiresAt(reserveExpires),
        metadata: {
          order_id: order.id,
          order_number: order.order_number,
        },
        payment_intent_data: {
          metadata: {
            order_id: order.id,
            order_number: order.order_number,
          },
        },
        line_items: [
          ...validated.lines.map((line) => ({
            quantity: line.quantity,
            price_data: {
              currency: "eur",
              unit_amount: line.unitCents,
              product_data: {
                name: `${line.brand} — ${line.productName}`,
                description: line.volumeLabel,
              },
            },
          })),
          ...(shippingCents > 0
            ? [
                {
                  quantity: 1,
                  price_data: {
                    currency: "eur",
                    unit_amount: shippingCents,
                    product_data: { name: fulfillmentLabel },
                  },
                },
              ]
            : []),
        ],
      },
      idempotencyKey
        ? { idempotencyKey: stripeIdempotencyKey(idempotencyKey, snapshot) }
        : undefined
    );
  } catch (err) {
    console.error("stripe session error", err instanceof Error ? err.message : "session_create_failed");
    await releaseReservations(supabaseAdmin, order.id, "release");
    safeRevalidateStorefrontStock(validated.lines.map((line) => line.slug));
    await supabaseAdmin
      .from("orders")
      .update({
        payment_status: "failed",
        checkout_idempotency_key: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .neq("payment_status", "paid");
    if (idempotencyKey) {
      await supabaseAdmin.from("checkout_idempotency_keys").delete().eq("key", idempotencyKey);
    }
    return NextResponse.json(
      { error: "Plačilne seje ni bilo mogoče ustvariti." },
      { status: 502 }
    );
  }

  if (!session.client_secret) {
    await releaseReservations(supabaseAdmin, order.id, "release");
    safeRevalidateStorefrontStock(validated.lines.map((line) => line.slug));
    try {
      await stripe.checkout.sessions.expire(session.id);
    } catch {
      /* session may already be unusable */
    }
    await supabaseAdmin
      .from("orders")
      .update({
        payment_status: "failed",
        checkout_idempotency_key: null,
        stripe_checkout_session_id: session.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .neq("payment_status", "paid");
    if (idempotencyKey) {
      await supabaseAdmin.from("checkout_idempotency_keys").delete().eq("key", idempotencyKey);
    }
    return NextResponse.json(
      { error: "Plačilne seje ni bilo mogoče ustvariti." },
      { status: 502 }
    );
  }

  await supabaseAdmin
    .from("orders")
    .update({ stripe_checkout_session_id: session.id })
    .eq("id", order.id);

  if (idempotencyKey) {
    await supabaseAdmin
      .from("checkout_idempotency_keys")
      .update({ stripe_checkout_session_id: session.id, order_id: order.id })
      .eq("key", idempotencyKey);
  }

  return NextResponse.json({
    clientSecret: session.client_secret,
    orderNumber: order.order_number,
    guestToken,
    testMode: stripeCheckoutCredentials().testMode,
    paymentState: "open",
  });
}
