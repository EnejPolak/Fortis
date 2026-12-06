import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import {
  POSTA_SI_DOMESTIC_FLAT_CENTS,
  quoteDeliveryShipping,
  resolveCheckoutFulfillment,
} from "../src/lib/commerce/shipping";

function loadEnv(path: string) {
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    const k = t.slice(0, i).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnv(".env.local");
process.env.SHIPPING_DELIVERY_ENABLED = "true";

async function main() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const lines = [{ variantId: "art-brut-disko-disko:50ml", quantity: 1 }];
  const productCents = 20500;

  const deliveryQuote = await quoteDeliveryShipping(supabase, lines, "SI");
  const pickup = await resolveCheckoutFulfillment(
    supabase,
    "pickup",
    lines,
    "SI"
  );
  const delivery = await resolveCheckoutFulfillment(
    supabase,
    "delivery",
    lines,
    "SI"
  );
  const nonSi = await quoteDeliveryShipping(supabase, lines, "DE");

  const pickupTotal = pickup.ok ? productCents + pickup.shippingCents : null;
  const deliveryTotal = delivery.ok
    ? productCents + delivery.shippingCents
    : null;

  console.log(
    JSON.stringify(
      {
        gate: process.env.SHIPPING_DELIVERY_ENABLED,
        deliveryQuote,
        pickupTotal,
        deliveryTotal,
        expectedPickup: 20500,
        expectedDelivery: 20500 + POSTA_SI_DOMESTIC_FLAT_CENTS,
        pickupMatches: pickupTotal === 20500,
        deliveryMatches: deliveryTotal === 20990,
        nonSiRejected: !nonSi.ok && nonSi.code === "UNSUPPORTED_COUNTRY",
      },
      null,
      2
    )
  );

  if (!deliveryQuote.ok) process.exit(1);
  if (pickupTotal !== 20500 || deliveryTotal !== 20990) process.exit(1);
  if (nonSi.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
