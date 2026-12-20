import assert from "node:assert/strict";
import Stripe from "stripe";
import {
  confirmationView,
  decideCheckoutReuse,
  paymentStatusAfterTerminalEvent,
} from "@/lib/commerce/checkout-payment";

async function testWebhookSignatureRoundTrip() {
  const stripe = new Stripe("sk_test_fixture_not_a_real_key", {
    apiVersion: "2026-11-18.endive",
  });
  const secret = "whsec_fixture_secret";
  const payload = JSON.stringify({
    id: "evt_fixture_paid",
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_fixture",
        object: "checkout.session",
        payment_status: "paid",
        amount_total: 12500,
        currency: "eur",
        metadata: { order_id: "order-fixture" },
      },
    },
  });
  const header = stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  const event = stripe.webhooks.constructEvent(payload, header, secret);
  assert.equal(event.type, "checkout.session.completed");
  const session = event.data.object as Stripe.Checkout.Session;
  assert.equal(session.payment_status, "paid");
  assert.equal(session.amount_total, 12500);
  assert.equal(session.metadata?.order_id, "order-fixture");

  assert.throws(() =>
    stripe.webhooks.constructEvent(payload, header, "whsec_other")
  );
}

function testCheckoutAndConfirmationMapping() {
  assert.equal(confirmationView("paid"), "paid");
  assert.equal(confirmationView("pending"), "checking");
  assert.equal(confirmationView("failed"), "failed");
  assert.equal(confirmationView("cancelled"), "cancelled");
  assert.equal(paymentStatusAfterTerminalEvent("paid", "expire"), "paid");
  assert.equal(paymentStatusAfterTerminalEvent("pending", "expire"), "cancelled");
  assert.equal(
    decideCheckoutReuse({
      paymentStatus: "pending",
      sessionStatus: "open",
      stripePaymentStatus: "unpaid",
      uiMode: "elements",
      hasClientSecret: true,
      storedSnapshot: "pickup|12500|fixture-scent:50ml:1",
      nextSnapshot: "pickup|12500|fixture-scent:50ml:1",
    }).action,
    "reuse"
  );
}

async function run() {
  await testWebhookSignatureRoundTrip();
  testCheckoutAndConfirmationMapping();
  console.log("stripe-webhook.test.ts: ok");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
