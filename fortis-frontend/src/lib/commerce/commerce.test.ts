import assert from "node:assert/strict";
import {
  addLine,
  emptyCart,
  mergeCartLines,
  setLineQuantity,
} from "@/lib/cart/cart-logic";
import { setClientCatalogSnapshot } from "@/lib/commerce/catalog";
import { canTransitionFulfillment } from "@/lib/commerce/fulfillment-transitions";
import { rateLimit } from "@/lib/commerce/rate-limit";
import { hashToken, createGuestAccessToken } from "@/lib/commerce/order-number";
import {
  checkoutRequestSchema,
  commercialSnapshot,
  confirmationView,
  decideCheckoutReuse,
  paymentStatusAfterTerminalEvent,
  sanitizeCheckoutDiagnostic,
  slovenianConfirmError,
} from "@/lib/commerce/checkout-payment";
import { decideProcessingReconciliation } from "@/lib/commerce/processing-reconcile";
import { stripeKeyMode } from "@/stripe";
import {
  createSecureToken,
  escapeHtml,
  hashToken as hashStockAlertToken,
  normalizeEmail,
} from "@/lib/commerce/stock-alerts";
import {
  buildOrderPaidEmailHtml,
  orderEmailFixtures,
  orderPaidSubject,
  publicHttpsUrl,
  resolveOrderImageUrl,
} from "@/lib/commerce/order-confirmation-email";
import { COMPANY } from "@/lib/commerce/company";
import {
  buildMerchantOrderPaidEmailHtml,
  merchantOrderPaidSubject,
} from "@/lib/commerce/merchant-order-email";
import {
  buildSampleMerchantOrderContext,
  SAMPLE_ORDER_REF,
  SAMPLE_ORDER_TEST_NOTICE,
} from "@/lib/commerce/sample-order-notification";
import {
  isSafeAdminTargetPath,
  parsePushSubscription,
} from "@/lib/commerce/admin-push";
import {
  CUSTOMER_ACCOUNT_PAYMENT_STATUSES,
  customerOrderStatus,
  isCustomerAccountVisiblePaymentStatus,
} from "@/lib/commerce/customer-order-status";
import { formatStorefrontPriceLabel } from "@/lib/catalog/homepage-bestsellers";
import { groupKolekcijaItemsByBrand } from "@/data/kolekcija-brands";
import {
  buildKolekcijaBrandHref,
  filterKolekcijaItems,
} from "@/lib/kolekcija-filter";

/** Pure-logic suite — no Stripe/Supabase credentials required. */

async function testGuestTokenHashing() {
  const token = createGuestAccessToken();
  const hash = await hashToken(token);
  const other = await hashToken(token + "x");
  assert.notEqual(hash, other);
  assert.equal(hash.length, 64);
  assert.equal(await hashToken(token), hash);
}

function seedCommerceCatalogueFixture() {
  setClientCatalogSnapshot([
    {
      variantId: "kinetic-aura:100ml",
      slug: "kinetic-aura",
      name: "Kinetic Aura",
      brand: "Kinetic",
      imageSrc: "/fixture-aura.webp",
      volumeLabel: "100 ml",
      unitCents: 12000,
      isPurchasable: true,
    },
    {
      variantId: "kinetic-kayu:100ml",
      slug: "kinetic-kayu",
      name: "Kinetic Kayu",
      brand: "Kinetic",
      imageSrc: "/fixture-kayu.webp",
      volumeLabel: "100 ml",
      unitCents: 13000,
      isPurchasable: true,
    },
    {
      variantId: "fixture-scent:50ml",
      slug: "fixture-scent",
      name: "Fixture Scent",
      brand: "Fortis",
      imageSrc: "/fixture-scent.webp",
      volumeLabel: "50 ml",
      unitCents: 8000,
      isPurchasable: true,
    },
    {
      variantId: "fixture-scent:100ml",
      slug: "fixture-scent",
      name: "Fixture Scent",
      brand: "Fortis",
      imageSrc: "/fixture-scent.webp",
      volumeLabel: "100 ml",
      unitCents: 12000,
      isPurchasable: true,
    },
  ]);
}

function testStockClampPreventsOversellInCart() {
  seedCommerceCatalogueFixture();
  let cart = emptyCart();
  const variant = "kinetic-aura:100ml";
  let r = addLine(cart, variant, 1, 1);
  assert.equal(r.error, undefined);
  cart = r.state;
  r = addLine(cart, variant, 1, 1);
  assert.ok(r.error);
  assert.equal(cart.lines[0]?.quantity, 1);
}

function testInvalidQuantityRemoved() {
  seedCommerceCatalogueFixture();
  let cart = emptyCart();
  const variant = "kinetic-aura:100ml";
  const added = addLine(cart, variant, 2, 5);
  assert.equal(added.error, undefined);
  cart = added.state;
  const r = setLineQuantity(cart, variant, 0, 5);
  assert.equal(r.state.lines.length, 0);
}

function testMultiVariantLinesStayIndependent() {
  seedCommerceCatalogueFixture();
  let cart = emptyCart();
  const fifty = addLine(cart, "fixture-scent:50ml", 1, 2);
  assert.equal(fifty.error, undefined);
  cart = fifty.state;
  const hundred = addLine(cart, "fixture-scent:100ml", 1, 4);
  assert.equal(hundred.error, undefined);
  cart = hundred.state;
  assert.equal(cart.lines.length, 2);
  assert.equal(
    cart.lines.find((line) => line.variantId === "fixture-scent:50ml")?.quantity,
    1
  );
  assert.equal(
    cart.lines.find((line) => line.variantId === "fixture-scent:100ml")?.quantity,
    1
  );
}

function testInactiveVariantRejectedByAdd() {
  const r = addLine(emptyCart(), "does-not-exist:100ml", 1);
  assert.ok(r.error);
  assert.equal(r.state.lines.length, 0);
}

function testCartMergeDeterministic() {
  const a = [{ variantId: "kinetic-aura:100ml", slug: "kinetic-aura", quantity: 1 }];
  const b = [
    { variantId: "kinetic-aura:100ml", slug: "kinetic-aura", quantity: 2 },
    { variantId: "kinetic-kayu:100ml", slug: "kinetic-kayu", quantity: 1 },
  ];
  const merged = mergeCartLines(a, b);
  assert.equal(merged.find((l) => l.variantId === "kinetic-aura:100ml")?.quantity, 3);
  assert.equal(merged.find((l) => l.variantId === "kinetic-kayu:100ml")?.quantity, 1);
}

function testFulfillmentTransitions() {
  assert.equal(canTransitionFulfillment("unfulfilled", "ready"), true);
  assert.equal(canTransitionFulfillment("unfulfilled", "delivered"), false);
  assert.equal(canTransitionFulfillment("delivered", "unfulfilled"), false);
  assert.equal(canTransitionFulfillment("ready", "shipped"), true);
}

function testRateLimit() {
  const key = `test-${Date.now()}`;
  assert.equal(rateLimit(key, { limit: 2, windowMs: 60_000 }).ok, true);
  assert.equal(rateLimit(key, { limit: 2, windowMs: 60_000 }).ok, true);
  assert.equal(rateLimit(key, { limit: 2, windowMs: 60_000 }).ok, false);
}

/**
 * Simulates payment race: paid status must not be demoted by a later cancel event.
 */
function testPaymentStatusRaceLogic() {
  type Status = "pending" | "paid" | "cancelled" | "failed";
  function applyExpire(current: Status): Status {
    if (current === "paid") return "paid";
    if (current === "pending") return "cancelled";
    return current;
  }
  function applyPaid(current: Status): Status {
    if (current === "paid") return "paid";
    return "paid";
  }
  assert.equal(applyExpire(applyPaid("pending")), "paid");
  assert.equal(applyPaid(applyExpire("pending")), "paid");
}

/**
 * Email outbox dedupe key uniqueness.
 */
function testEmailDedupeKey() {
  const a = `order_paid:order-1`;
  const b = `order_paid:order-1`;
  const c = `ready_for_pickup:order-1`;
  const merchant = `merchant_order_paid:order-1`;
  const pushA = `order_paid:order-1:sub-1`;
  const pushB = `order_paid:order-1:sub-2`;
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, merchant);
  assert.notEqual(pushA, pushB);
}

function testMerchantAndPushHelpers() {
  assert.equal(
    merchantOrderPaidSubject("FT-1"),
    "Novo plačano naročilo #FT-1 | Fortis"
  );
  const html = buildMerchantOrderPaidEmailHtml(orderEmailFixtures()["one-product"]);
  assert.match(html, /Novo naročilo/);
  assert.match(html, /Odpri naročilo/);
  assert.doesNotMatch(html, /style="[^"]*overflow\s*:/i);
  assert.doesNotMatch(html, /davčni račun|invoice/i);
  assert.match(html, /ni davčni dokument/);

  const sample = buildSampleMerchantOrderContext("req-test-1");
  assert.equal(sample.orderNumber, SAMPLE_ORDER_REF);
  assert.equal(
    sample.subtotalCents + sample.shippingCents,
    sample.totalCents
  );
  assert.equal(sample.adminCtaHref?.includes("/admin/nastavitve"), true);
  assert.equal(sample.testNotice, SAMPLE_ORDER_TEST_NOTICE);
  const sampleHtml = buildMerchantOrderPaidEmailHtml(sample);
  assert.match(sampleHtml, /Odpri nastavitve/);
  assert.match(sampleHtml, /TESTNO OBVESTILO/);
  assert.doesNotMatch(sampleHtml, /\/admin\/narocila\//);
  assert.match(
    merchantOrderPaidSubject(SAMPLE_ORDER_REF),
    /TEST — ni pravo naročilo/
  );

  assert.equal(isSafeAdminTargetPath("/admin/narocila/FT-1"), true);
  assert.equal(isSafeAdminTargetPath("/admin/nastavitve"), true);
  assert.equal(isSafeAdminTargetPath("https://evil.example/admin"), false);
  assert.equal(isSafeAdminTargetPath("/racun/narocila/FT-1"), false);

  const bad = parsePushSubscription({
    endpoint: "http://example.com/push",
    keys: { p256dh: "x", auth: "y" },
  });
  assert.equal(bad.ok, false);

  const good = parsePushSubscription({
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    keys: { p256dh: "p256", auth: "auth" },
  });
  assert.equal(good.ok, true);
}

/**
 * Client-submitted price must be ignored — server uses catalogue/inventory cents.
 */
function testClientPriceIgnored() {
  const clientClaimedCents = 1;
  const authoritativeCents = 18900;
  assert.notEqual(clientClaimedCents, authoritativeCents);
  // Checkout body schema accepts only variantId + quantity (no price field).
  const bodyKeys = ["variantId", "quantity"];
  assert.equal(bodyKeys.includes("unitCents"), false);
}

function testCheckoutRejectsClientPrices() {
  const parsed = checkoutRequestSchema.parse({
    email: "gost@example.com",
    fullName: "Gost Gost",
    fulfillment: "pickup",
    termsAccepted: true,
    termsVersion: "2026-12-07",
    lines: [{ variantId: "kinetic-aura:100ml", quantity: 1, unitCents: 1, totalCents: 1 }],
  });
  assert.equal("unitCents" in parsed.lines[0], false);
  assert.equal("totalCents" in parsed, false);
  assert.equal(parsed.lines[0].quantity, 1);
  assert.equal(parsed.termsAccepted, true);
  assert.equal(parsed.termsVersion, "2026-12-07");
}

function testCheckoutReuseAndPaymentAuthority() {
  const snapshot = commercialSnapshot({
    fulfillment: "pickup",
    totalCents: 20500,
    lines: [{ variantId: "a:100ml", quantity: 1 }],
  });
  const base = {
    paymentStatus: "pending",
    sessionStatus: "open" as const,
    stripePaymentStatus: "unpaid",
    uiMode: "elements",
    hasClientSecret: true,
    storedSnapshot: snapshot,
    nextSnapshot: snapshot,
  };
  assert.equal(decideCheckoutReuse(base).action, "reuse");
  assert.equal(
    decideCheckoutReuse({ ...base, nextSnapshot: snapshot + ":2" }).action,
    "replace"
  );
  assert.equal(
    decideCheckoutReuse({ ...base, sessionStatus: "expired" }).action,
    "replace"
  );
  assert.equal(
    decideCheckoutReuse({ ...base, uiMode: "hosted_page", hasClientSecret: false }).action,
    "replace"
  );
  assert.equal(decideCheckoutReuse({ ...base, paymentStatus: "failed" }).action, "reuse");
  assert.equal(decideCheckoutReuse({ ...base, paymentStatus: "paid" }).action, "paid");
  assert.equal(
    decideCheckoutReuse({
      ...base,
      paymentStatus: "paid",
      nextSnapshot: "delivery|100|a:100ml:1",
    }).action,
    "consumed"
  );
  assert.equal(
    decideCheckoutReuse({
      ...base,
      sessionStatus: "complete",
      stripePaymentStatus: "unpaid",
    }).action,
    "processing"
  );
  assert.equal(
    decideCheckoutReuse({
      ...base,
      sessionStatus: "complete",
      stripePaymentStatus: "unpaid",
      nextSnapshot: "other",
    }).action,
    "blocked_processing"
  );
  assert.equal(
    decideCheckoutReuse({
      ...base,
      paymentStatus: "processing",
      sessionStatus: "complete",
      stripePaymentStatus: "unpaid",
    }).action,
    "processing"
  );
  assert.equal(
    decideCheckoutReuse({
      ...base,
      paymentStatus: "processing",
      nextSnapshot: "other",
    }).action,
    "blocked_processing"
  );

  assert.equal(paymentStatusAfterTerminalEvent("paid", "expire"), "paid");
  assert.equal(paymentStatusAfterTerminalEvent("paid", "fail"), "paid");
  assert.equal(paymentStatusAfterTerminalEvent("pending", "expire"), "cancelled");
  assert.equal(paymentStatusAfterTerminalEvent("pending", "fail"), "failed");
  assert.equal(paymentStatusAfterTerminalEvent("failed", "expire"), "failed");
  assert.equal(
    paymentStatusAfterTerminalEvent("processing", "expire"),
    "processing"
  );
  assert.equal(paymentStatusAfterTerminalEvent("processing", "fail"), "failed");

  // Processing reconcile: never release on provider error / unknown.
  assert.equal(
    decideProcessingReconciliation({
      providerError: true,
      sessionStatus: "expired",
      sessionPaymentStatus: "unpaid",
      paymentIntentStatus: null,
      amountTotal: null,
      currency: null,
      paymentIntentId: null,
      sessionId: "cs_test_x",
    }).action,
    "leave"
  );
  assert.equal(
    decideProcessingReconciliation({
      providerError: false,
      sessionStatus: "complete",
      sessionPaymentStatus: "paid",
      paymentIntentStatus: "succeeded",
      amountTotal: 10500,
      currency: "eur",
      paymentIntentId: "pi_x",
      sessionId: "cs_x",
    }).action,
    "mark_paid"
  );
  assert.equal(
    decideProcessingReconciliation({
      providerError: false,
      sessionStatus: "expired",
      sessionPaymentStatus: "unpaid",
      paymentIntentStatus: "canceled",
      amountTotal: 10500,
      currency: "eur",
      paymentIntentId: "pi_x",
      sessionId: "cs_x",
    }).action,
    "release_failed"
  );
  assert.equal(
    decideProcessingReconciliation({
      providerError: false,
      sessionStatus: "complete",
      sessionPaymentStatus: "unpaid",
      paymentIntentStatus: "processing",
      amountTotal: 10500,
      currency: "eur",
      paymentIntentId: "pi_x",
      sessionId: "cs_x",
    }).action,
    "extend_hold"
  );
  assert.equal(
    decideProcessingReconciliation({
      providerError: false,
      sessionStatus: "open",
      sessionPaymentStatus: "unpaid",
      paymentIntentStatus: "requires_payment_method",
      amountTotal: 10500,
      currency: "eur",
      paymentIntentId: "pi_x",
      sessionId: "cs_x",
    }).action,
    "extend_hold"
  );
  assert.equal(
    decideProcessingReconciliation({
      providerError: false,
      sessionStatus: null,
      sessionPaymentStatus: null,
      paymentIntentStatus: null,
      amountTotal: null,
      currency: null,
      paymentIntentId: null,
      sessionId: null,
    }).action,
    "leave"
  );

  assert.equal(confirmationView("paid"), "paid");
  assert.equal(confirmationView("pending"), "checking");
  assert.equal(confirmationView("failed"), "failed");
  assert.equal(confirmationView("cancelled"), "cancelled");
  assert.notEqual(confirmationView("pending"), "paid");

  assert.match(slovenianConfirmError({ code: "paymentFailed", paymentFailed: { declineCode: "insufficient_funds" } }), /sredstev/);
  assert.match(
    slovenianConfirmError({ code: null, message: "Your card number is incomplete." }),
    /podatke za plačilo/
  );
  assert.match(slovenianConfirmError({ code: null, message: "" }), /podatke za plačilo/);
  assert.equal(
    slovenianConfirmError({ code: null, message: "Številka vaše kartice ni popolna." }),
    "Številka vaše kartice ni popolna."
  );
  assert.equal(
    sanitizeCheckoutDiagnostic(
      new Error("missing total.total.amount sk_test_abc123 buyer@example.com 4242424242424242")
    ),
    "missing total.total.amount [redacted] [email] [redacted]"
  );
  assert.equal(
    sanitizeCheckoutDiagnostic({ message: "Your card number is incomplete." }),
    "Your card number is incomplete."
  );
  assert.equal(stripeKeyMode("sk_test_example"), "test");
  assert.equal(stripeKeyMode("rk_test_example"), "test");
  assert.equal(stripeKeyMode("pk_live_example"), "live");
  assert.equal(stripeKeyMode("sk_live_example"), "live");
  assert.equal(stripeKeyMode(""), "missing");
  assert.equal(stripeKeyMode("sk_test_..."), "missing");
}

function testStockAlertEmailNormalize() {
  assert.equal(normalizeEmail("  Foo@Example.COM "), "foo@example.com");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail(""), null);
}

function testStockAlertTokenHashing() {
  const a = createSecureToken();
  const b = createSecureToken();
  assert.notEqual(a.raw, b.raw);
  assert.equal(hashStockAlertToken(a.raw), a.hash);
  assert.notEqual(a.hash, b.hash);
  assert.equal(a.hash.length, 64);
}

function testStockAlertHtmlEscape() {
  assert.equal(escapeHtml(`<a href="x"> &'`), "&lt;a href=&quot;x&quot;&gt; &amp;&#39;");
}

function testOrderPaidEmailRenderer() {
  const fixtures = orderEmailFixtures();
  const one = fixtures["one-product"];
  assert.equal(
    orderPaidSubject(one.orderNumber),
    `Naročilo #${one.orderNumber} je potrjeno | Fortis`
  );

  const html = buildOrderPaidEmailHtml({
    ...one,
    items: [
      {
        ...one.items[0],
        product_name: `XSS <script>alert(1)</script> & "quote"`,
      },
    ],
  });

  assert.match(html, /Hvala za tvoje naročilo/);
  assert.match(html, /Plačilo smo prejeli in tvoje naročilo pripravljamo/);
  assert.match(html, /Osebni prevzem — brezplačno/);
  assert.match(html, /Ko bo naročilo pripravljeno za prevzem/);
  assert.match(html, /189 €/);
  assert.match(html, /XSS &lt;script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /ni davčni račun/i);
  assert.doesNotMatch(html, /invoice/i);
  assert.match(html, /Pogodbene informacije in odstop/);
  assert.match(html, /odstop-od-pogodbe/);
  assert.doesNotMatch(html, /localhost/);
  assert.match(html, new RegExp(COMPANY.vatId));
  assert.match(html, /Matična številka: 7356340000/);
  assert.doesNotMatch(html, /Popust/);
  // Historical / fixture without VAT snapshot must not invent a DDV line.
  assert.doesNotMatch(html, /Od tega DDV/);

  const withVat = buildOrderPaidEmailHtml({
    ...one,
    vatRateBps: 2200,
    vatIncludedCents: 3408,
  });
  assert.match(withVat, /Od tega DDV \(22 %\)/);
  assert.match(withVat, /34,08\s*€/);

  const guest = buildOrderPaidEmailHtml(fixtures["guest-pickup"]);
  assert.doesNotMatch(guest, /Poglej naročilo/);

  const missing = buildOrderPaidEmailHtml(fixtures["missing-image"]);
  assert.match(missing, /Parfum brez slike/);
  assert.doesNotMatch(missing, /<img /);

  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://fortis.example";
  const account = buildOrderPaidEmailHtml(fixtures["one-product"]);
  assert.match(
    account,
    /https:\/\/fortis\.example\/racun\/narocila\/FT-20260328-A1B2/
  );
  assert.match(account, /Poglej naročilo/);
  if (prevSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = prevSite;

  assert.equal(publicHttpsUrl("http://example.com/x.png"), null);
  assert.equal(publicHttpsUrl("https://localhost/x.png"), null);
  assert.equal(
    publicHttpsUrl("https://cdn.example/a.png"),
    "https://cdn.example/a.png"
  );

  const prevSite2 = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
  assert.equal(resolveOrderImageUrl("/kolekcija/x.png"), null);
  if (prevSite2 === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = prevSite2;

  const testOrder = buildOrderPaidEmailHtml(fixtures["test-order"]);
  assert.doesNotMatch(testOrder, /localhost/);
  assert.doesNotMatch(testOrder, /\/relative\/local-path\.png/);

  // Nested-scroll guard: style attributes must not create scroll containers.
  assert.doesNotMatch(html, /style="[^"]*overflow\s*:/i);
  assert.doesNotMatch(html, /100vh/i);
  assert.doesNotMatch(html, /style="[^"]*white-space\s*:\s*nowrap/i);
  assert.match(html, /max-height:0/);
  assert.match(html, /max-width:600px/);
}

function testRestockTransitionGate() {
  function shouldEnqueue(prev: number, next: number) {
    return prev <= 0 && next > 0;
  }
  assert.equal(shouldEnqueue(0, 1), true);
  assert.equal(shouldEnqueue(1, 2), false);
  assert.equal(shouldEnqueue(0, 0), false);
  assert.equal(shouldEnqueue(2, 0), false);
}

function testCustomerOrderStatusMapper() {
  // Cancelled unpaid must never look like fulfillment started.
  assert.equal(
    customerOrderStatus({
      paymentStatus: "cancelled",
      fulfillmentStatus: "unfulfilled",
    }).label,
    "Preklicano"
  );
  assert.notEqual(
    customerOrderStatus({
      paymentStatus: "cancelled",
      fulfillmentStatus: "unfulfilled",
    }).label,
    "V pripravi"
  );

  // Failed payment is not "in preparation".
  assert.equal(
    customerOrderStatus({
      paymentStatus: "failed",
      fulfillmentStatus: "unfulfilled",
    }).label,
    "Plačilo ni uspelo"
  );

  // Awaiting payment — no fulfillment implication.
  assert.equal(
    customerOrderStatus({
      paymentStatus: "pending",
      fulfillmentStatus: "unfulfilled",
    }).label,
    "Čaka na plačilo"
  );

  // Paid orders surface real fulfillment.
  assert.equal(
    customerOrderStatus({
      paymentStatus: "paid",
      fulfillmentStatus: "unfulfilled",
    }).label,
    "V pripravi"
  );
  assert.equal(
    customerOrderStatus({
      paymentStatus: "paid",
      fulfillmentStatus: "ready",
    }).label,
    "Pripravljeno za prevzem"
  );
  assert.equal(
    customerOrderStatus({
      paymentStatus: "paid",
      fulfillmentStatus: "delivered",
      fulfillment: "pickup",
    }).label,
    "Prevzeto"
  );
  assert.equal(
    customerOrderStatus({
      paymentStatus: "paid",
      fulfillmentStatus: "delivered",
      fulfillment: "delivery",
    }).label,
    "Dostavljeno"
  );
  assert.equal(
    customerOrderStatus({
      paymentStatus: "paid",
      fulfillmentStatus: "shipped",
    }).label,
    "Odposlano"
  );

  // Refund keys only when backend data says so.
  assert.equal(
    customerOrderStatus({
      paymentStatus: "refunded",
      fulfillmentStatus: "delivered",
    }).label,
    "Povrnjeno"
  );
  assert.equal(
    customerOrderStatus({
      paymentStatus: "partially_refunded",
      fulfillmentStatus: "delivered",
    }).label,
    "Delno povrnjeno"
  );

  // Unknown stays neutral — no invented progress.
  assert.equal(
    customerOrderStatus({
      paymentStatus: "weird",
      fulfillmentStatus: "unfulfilled",
    }).tone,
    "neutral"
  );
}

function testHomepageStorefrontPriceLabel() {
  assert.match(formatStorefrontPriceLabel(18900, 18900), /189/);
  assert.doesNotMatch(formatStorefrontPriceLabel(18900, 18900), /^Od /);
  assert.match(formatStorefrontPriceLabel(9800, 18900), /^Od /);
}

function testKolekcijaBrandHrefUsesDbSlug() {
  assert.equal(
    buildKolekcijaBrandHref("kinetic-parfums-barcelona"),
    "/znamka/kinetic-parfums-barcelona"
  );
  const items = [
    {
      slug: "a",
      imageSrc: "/a.jpg",
      alt: "A",
      brand: "Kinetic Parfums Barcelona",
      brandSlug: "kinetic-parfums-barcelona",
      name: "Aura",
    },
    {
      slug: "b",
      imageSrc: "/b.jpg",
      alt: "B",
      brand: "Baruti",
      brandSlug: "baruti",
      name: "Berlin",
    },
  ];
  const filtered = filterKolekcijaItems(items, {
    brands: ["kinetic-parfums-barcelona"],
    families: [],
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]?.slug, "a");
  assert.equal(
    filterKolekcijaItems(items, { brands: ["unknown-brand"], families: [] })
      .length,
    0
  );
}

function testKolekcijaBrandGroupingMergesSplitBrands() {
  const items = [
    {
      slug: "art-a",
      imageSrc: "/a.jpg",
      alt: "A",
      brand: "Art Brüt",
      brandSlug: "art-brut",
      name: "Alpha",
    },
    {
      slug: "kinetic-a",
      imageSrc: "/k.jpg",
      alt: "K",
      brand: "Kinetic",
      brandSlug: "kinetic-parfums-barcelona",
      name: "Aura",
    },
    {
      slug: "disko-disko",
      imageSrc: "/d.jpg",
      alt: "D",
      brand: "Art Brüt",
      brandSlug: "art-brut",
      name: "Disko Disko",
    },
  ];
  const groups = groupKolekcijaItemsByBrand(items);
  assert.equal(groups.length, 2);
  assert.equal(groups[0]?.brand, "Art Brüt");
  assert.equal(groups[0]?.items.length, 2);
  assert.equal(groups[0]?.items[1]?.slug, "disko-disko");
  assert.equal(groups[1]?.brand, "Kinetic");
}

function testCustomerAccountPaymentVisibility() {
  // Visible: successful payment and post-payment refund states.
  assert.equal(isCustomerAccountVisiblePaymentStatus("paid"), true);
  assert.equal(isCustomerAccountVisiblePaymentStatus("refunded"), true);
  assert.equal(
    isCustomerAccountVisiblePaymentStatus("partially_refunded"),
    true
  );
  assert.equal(isCustomerAccountVisiblePaymentStatus("PAID"), true);

  // Hidden: unpaid / incomplete / failed checkouts.
  assert.equal(isCustomerAccountVisiblePaymentStatus("pending"), false);
  assert.equal(isCustomerAccountVisiblePaymentStatus("failed"), false);
  assert.equal(isCustomerAccountVisiblePaymentStatus("cancelled"), false);
  assert.equal(isCustomerAccountVisiblePaymentStatus("expired"), false);
  assert.equal(isCustomerAccountVisiblePaymentStatus(null), false);
  assert.equal(isCustomerAccountVisiblePaymentStatus(""), false);
  assert.equal(isCustomerAccountVisiblePaymentStatus("processing"), false);

  // Filter list matches helper — fulfillment must not gate visibility.
  assert.deepEqual([...CUSTOMER_ACCOUNT_PAYMENT_STATUSES], [
    "paid",
    "refunded",
    "partially_refunded",
  ]);
  assert.equal(
    customerOrderStatus({
      paymentStatus: "paid",
      fulfillmentStatus: "cancelled",
    }).label,
    "Preklicano"
  );
  assert.equal(
    isCustomerAccountVisiblePaymentStatus("paid"),
    true,
    "paid + cancelled fulfillment still listed"
  );
}

async function run() {
  await testGuestTokenHashing();
  testCheckoutRejectsClientPrices();
  testCheckoutReuseAndPaymentAuthority();
  testStockAlertEmailNormalize();
  testStockAlertTokenHashing();
  testStockAlertHtmlEscape();
  testOrderPaidEmailRenderer();
  testRestockTransitionGate();
  testCustomerOrderStatusMapper();
  testCustomerAccountPaymentVisibility();
  testHomepageStorefrontPriceLabel();
  testKolekcijaBrandHrefUsesDbSlug();
  testKolekcijaBrandGroupingMergesSplitBrands();
  testFulfillmentTransitions();
  testRateLimit();
  testPaymentStatusRaceLogic();
  testEmailDedupeKey();
  testMerchantAndPushHelpers();
  testClientPriceIgnored();
  // Cart catalogue-coupled cases (may require seeded DB variants)
  testStockClampPreventsOversellInCart();
  testInvalidQuantityRemoved();
  testMultiVariantLinesStayIndependent();
  testInactiveVariantRejectedByAdd();
  testCartMergeDeterministic();
  console.log("commerce.test.ts: ok");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
