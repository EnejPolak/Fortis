import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { reservationExpiresAt, RESERVATION_TTL_MS } from "@/lib/commerce/inventory";
import { addLine, emptyCart } from "@/lib/cart/cart-logic";
import { setClientCatalogSnapshot } from "@/lib/commerce/catalog";

const root = path.join(__dirname, "../../..");
const reserveSql = fs.readFileSync(
  path.join(root, "supabase/migrations/014_reserve_stock_idempotent.sql"),
  "utf8"
);
const hardeningSql = fs.readFileSync(
  path.join(root, "supabase/migrations/004_commerce_hardening.sql"),
  "utf8"
);
const inventoryTs = fs.readFileSync(
  path.join(root, "src/lib/commerce/inventory.ts"),
  "utf8"
);

function testReserveSqlDecrementsAvailableAndRejectsOversell() {
  assert.match(reserveSql, /create or replace function public\.reserve_stock_for_order/);
  assert.match(reserveSql, /for update/);
  assert.match(reserveSql, /raise exception 'INSUFFICIENT_STOCK:%:%:%'/);
  assert.match(reserveSql, /raise exception 'NO_INVENTORY:%'/);
  assert.match(reserveSql, /raise exception 'EMPTY_ITEMS'/);
  assert.match(reserveSql, /raise exception 'INVALID_ITEM'/);
  assert.match(
    reserveSql,
    /stock_quantity = stock_quantity - needed/
  );
  assert.match(reserveSql, /needed := item\.quantity - already/);
  assert.match(reserveSql, /if needed <= 0 then/);
  assert.match(reserveSql, /'reserve'/);
  assert.match(
    reserveSql,
    /grant execute on function public\.reserve_stock_for_order\(uuid, jsonb, timestamptz\) to service_role/
  );
}

function testCommitConsumesReservationWithoutRestoringStock() {
  const commitFn = hardeningSql.slice(
    hardeningSql.indexOf("create or replace function public.commit_reservations_for_order"),
    hardeningSql.indexOf("create or replace function public.release_reservations_for_order")
  );
  assert.match(commitFn, /status = 'committed'/);
  assert.match(commitFn, /'commit'/);
  assert.doesNotMatch(commitFn, /stock_quantity = stock_quantity \+/);
}

function testReleaseRestoresAvailableStock() {
  const releaseFn = hardeningSql.slice(
    hardeningSql.indexOf("create or replace function public.release_reservations_for_order")
  );
  assert.match(releaseFn, /stock_quantity = stock_quantity \+ rec\.quantity/);
  assert.match(releaseFn, /status = new_status/);
  assert.match(releaseFn, /p_reason = 'expired'/);
}

function testAppMapsReserveFailures() {
  assert.match(inventoryTs, /rpc\("reserve_stock_for_order"/);
  assert.match(inventoryTs, /rpc\("commit_reservations_for_order"/);
  assert.match(inventoryTs, /rpc\("release_reservations_for_order"/);
  assert.match(inventoryTs, /INSUFFICIENT_STOCK/);
  assert.match(inventoryTs, /NO_INVENTORY/);
  const from = new Date("2026-12-20T00:00:00.000Z");
  assert.equal(
    reservationExpiresAt(from).getTime() - from.getTime(),
    RESERVATION_TTL_MS
  );
}

function testCartClampUsesRealCartLogic() {
  setClientCatalogSnapshot([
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

  let cart = emptyCart();
  const first = addLine(cart, "fixture-scent:50ml", 1, 1);
  assert.equal(first.error, undefined);
  cart = first.state;
  const oversell = addLine(cart, "fixture-scent:50ml", 1, 1);
  assert.ok(oversell.error);
  assert.equal(cart.lines[0]?.quantity, 1);

  const hundred = addLine(cart, "fixture-scent:100ml", 1, 2);
  assert.equal(hundred.error, undefined);
  assert.equal(hundred.state.lines.length, 2);
}

testReserveSqlDecrementsAvailableAndRejectsOversell();
testCommitConsumesReservationWithoutRestoringStock();
testReleaseRestoresAvailableStock();
testAppMapsReserveFailures();
testCartClampUsesRealCartLogic();
console.log("inventory-flow.test.ts: ok");
