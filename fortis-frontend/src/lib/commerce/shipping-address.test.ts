import assert from "node:assert/strict";
import {
  formatCountryLabel,
  formatOrderShippingAddressForCopy,
  isCompleteOrderShippingAddress,
  parseOrderShippingAddress,
} from "@/lib/commerce/shipping-address";

const checkoutSnapshot = {
  fullName: "Ana Primer",
  line1: "Trubarjeva cesta 1",
  line2: "Stanovanje 4",
  city: "Ljubljana",
  postalCode: "1000",
  country: "SI",
  phone: "+386 40 000 000",
};

const parsed = parseOrderShippingAddress(checkoutSnapshot);
assert.ok(parsed);
assert.equal(parsed.fullName, "Ana Primer");
assert.equal(parsed.line1, "Trubarjeva cesta 1");
assert.equal(parsed.line2, "Stanovanje 4");
assert.equal(parsed.postalCode, "1000");
assert.equal(parsed.city, "Ljubljana");
assert.equal(parsed.country, "SI");
assert.equal(parsed.phone, "+386 40 000 000");
assert.equal(isCompleteOrderShippingAddress(parsed), true);

assert.equal(parseOrderShippingAddress(null), null);
assert.equal(parseOrderShippingAddress({}), null);
assert.equal(parseOrderShippingAddress("Trubarjeva 1"), null);
assert.equal(parseOrderShippingAddress([]), null);

const snake = parseOrderShippingAddress({
  full_name: "Bojan Test",
  line1: "Cankarjeva 2",
  postal_code: "2000",
  city: "Maribor",
  country: "SI",
});
assert.ok(snake);
assert.equal(snake.fullName, "Bojan Test");
assert.equal(snake.postalCode, "2000");
assert.equal(isCompleteOrderShippingAddress(snake), true);

const incomplete = parseOrderShippingAddress({
  fullName: "Ana Primer",
  city: "Ljubljana",
});
assert.ok(incomplete);
assert.equal(isCompleteOrderShippingAddress(incomplete), false);

assert.equal(formatCountryLabel("SI"), "Slovenija");
assert.equal(formatCountryLabel("si"), "Slovenija");
assert.equal(formatCountryLabel("AT"), "AT");

assert.equal(
  formatOrderShippingAddressForCopy(parsed),
  [
    "Ana Primer",
    "Trubarjeva cesta 1",
    "Stanovanje 4",
    "1000 Ljubljana",
    "Slovenija",
    "+386 40 000 000",
  ].join("\n")
);

const withoutOptional = parseOrderShippingAddress({
  fullName: "Ana Primer",
  line1: "Trubarjeva cesta 1",
  line2: "",
  city: "Ljubljana",
  postalCode: "1000",
  country: "SI",
  phone: "",
});
assert.ok(withoutOptional);
assert.equal(
  formatOrderShippingAddressForCopy(withoutOptional, {
    fullName: "Drugo Ime",
    phone: "+386 41 111 111",
  }),
  [
    "Ana Primer",
    "Trubarjeva cesta 1",
    "1000 Ljubljana",
    "Slovenija",
    "+386 41 111 111",
  ].join("\n")
);

console.log("shipping-address tests passed");
