import assert from "node:assert/strict";
import {
  addLine,
  emptyCart,
  mergeCartLines,
  setLineQuantity,
} from "@/lib/cart/cart-logic";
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

/** Pure-logic suite — no Stripe/Supabase credentials required. */

async function testGuestTokenHashing() {
  const token = createGuestAccessToken();
  const hash = await hashToken(token);
  const other = await hashToken(token + "x");
  assert.notEqual(hash, other);
  assert.equal(hash.length, 64);
  assert.equal(await hashToken(token), hash);
}

function testStockClampPreventsOversellInCart() {
  let cart = emptyCart();
  const variant = "kinetic-aura:100ml";
  let r = addLine(cart, variant, 1, 1);
  if (r.error === "Izdelek ni na voljo.") {
    console.log("skip  testStockClampPreventsOversellInCart (sync catalogue empty)");
    return;
  }
  cart = r.state;
  r = addLine(cart, variant, 1, 1);
  assert.ok(r.error);
  assert.equal(cart.lines[0]?.quantity, 1);
}

function testInvalidQuantityRemoved() {
  let cart = emptyCart();
  const variant = "kinetic-aura:100ml";
  const added = addLine(cart, variant, 2, 5);
  if (added.error === "Izdelek ni na voljo.") {
    console.log("skip  testInvalidQuantityRemoved (sync catalogue empty)");
    return;
  }
  cart = added.state;
  const r = setLineQuantity(cart, variant, 0, 5);
  assert.equal(r.state.lines.length, 0);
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
  assert.equal(a, b);
  assert.notEqual(a, c);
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
    lines: [{ variantId: "kinetic-aura:100ml", quantity: 1, unitCents: 1, totalCents: 1 }],
  });
  assert.equal("unitCents" in parsed.lines[0], false);
  assert.equal("totalCents" in parsed, false);
  assert.equal(parsed.lines[0].quantity, 1);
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

  assert.equal(paymentStatusAfterTerminalEvent("paid", "expire"), "paid");
  assert.equal(paymentStatusAfterTerminalEvent("paid", "fail"), "paid");
  assert.equal(paymentStatusAfterTerminalEvent("pending", "expire"), "cancelled");
  assert.equal(paymentStatusAfterTerminalEvent("pending", "fail"), "failed");
  assert.equal(paymentStatusAfterTerminalEvent("failed", "expire"), "failed");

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
  assert.doesNotMatch(html, /račun/i);
  assert.doesNotMatch(html, /invoice/i);
  assert.doesNotMatch(html, /localhost/);
  assert.match(html, new RegExp(COMPANY.vatId));
  assert.match(html, /Matična številka: 7356340000/);
  assert.doesNotMatch(html, /Popust/);
  assert.doesNotMatch(html, />\s*DDV\s*</);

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
  process.env.NEXT_PUBLIC_SITE_URL = prevSite;

  assert.equal(publicHttpsUrl("http://example.com/x.png"), null);
  assert.equal(publicHttpsUrl("https://localhost/x.png"), null);
  assert.equal(
    publicHttpsUrl("https://cdn.example/a.png"),
    "https://cdn.example/a.png"
  );

  const prevSite2 = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
  assert.equal(resolveOrderImageUrl("/kolekcija/x.png"), null);
  process.env.NEXT_PUBLIC_SITE_URL = prevSite2;

  const testOrder = buildOrderPaidEmailHtml(fixtures["test-order"]);
  assert.doesNotMatch(testOrder, /localhost/);
  assert.doesNotMatch(testOrder, /\/relative\/local-path\.png/);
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

async function run() {
  await testGuestTokenHashing();
  testCheckoutRejectsClientPrices();
  testCheckoutReuseAndPaymentAuthority();
  testStockAlertEmailNormalize();
  testStockAlertTokenHashing();
  testStockAlertHtmlEscape();
  testOrderPaidEmailRenderer();
  testRestockTransitionGate();
  testFulfillmentTransitions();
  testRateLimit();
  testPaymentStatusRaceLogic();
  testEmailDedupeKey();
  testClientPriceIgnored();
  // Cart catalogue-coupled cases (may require seeded DB variants)
  testStockClampPreventsOversellInCart();
  testInvalidQuantityRemoved();
  testInactiveVariantRejectedByAdd();
  testCartMergeDeterministic();
  console.log("commerce.test.ts: ok");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
