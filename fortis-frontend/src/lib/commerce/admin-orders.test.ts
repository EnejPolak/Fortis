import assert from "node:assert/strict";
import {
  ADMIN_MANAGED_PAYMENT_STATUSES,
  ADMIN_PAID_ORDERS_OR_FILTER,
  applyAdminPaidOrdersFilter,
  isAdminManagedOrder,
  isAdminManagedPaymentStatus,
} from "@/lib/commerce/admin-orders";

assert.deepEqual([...ADMIN_MANAGED_PAYMENT_STATUSES], [
  "paid",
  "refunded",
  "partially_refunded",
]);

assert.equal(
  ADMIN_PAID_ORDERS_OR_FILTER,
  "paid_at.not.is.null,payment_status.in.(paid,refunded,partially_refunded)"
);

assert.equal(isAdminManagedPaymentStatus("paid"), true);
assert.equal(isAdminManagedPaymentStatus("PAID"), true);
assert.equal(isAdminManagedPaymentStatus("refunded"), true);
assert.equal(isAdminManagedPaymentStatus("partially_refunded"), true);
assert.equal(isAdminManagedPaymentStatus("pending"), false);
assert.equal(isAdminManagedPaymentStatus("processing"), false);
assert.equal(isAdminManagedPaymentStatus("failed"), false);
assert.equal(isAdminManagedPaymentStatus("cancelled"), false);

assert.equal(
  isAdminManagedOrder({ paymentStatus: "pending", paidAt: null }),
  false
);
assert.equal(
  isAdminManagedOrder({ paymentStatus: "processing", paidAt: null }),
  false
);
assert.equal(
  isAdminManagedOrder({ paymentStatus: "failed", paidAt: null }),
  false
);
assert.equal(
  isAdminManagedOrder({ paymentStatus: "cancelled", paidAt: null }),
  false
);
assert.equal(
  isAdminManagedOrder({ paymentStatus: "paid", paidAt: "2026-01-01T00:00:00Z" }),
  true
);
assert.equal(
  isAdminManagedOrder({
    paymentStatus: "refunded",
    paidAt: "2026-01-01T00:00:00Z",
  }),
  true
);
assert.equal(
  isAdminManagedOrder({
    paymentStatus: "cancelled",
    paidAt: "2026-01-01T00:00:00Z",
  }),
  true
);

const orCalls: string[] = [];
const notCalls: Array<[string, string, null]> = [];
const fakeQuery = {
  or(filters: string) {
    orCalls.push(filters);
    return this;
  },
  not(column: string, operator: string, value: null) {
    notCalls.push([column, operator, value]);
    return this;
  },
};

orCalls.length = 0;
notCalls.length = 0;
applyAdminPaidOrdersFilter(fakeQuery);
assert.deepEqual(orCalls, [ADMIN_PAID_ORDERS_OR_FILTER]);
assert.deepEqual(notCalls, []);

orCalls.length = 0;
notCalls.length = 0;
applyAdminPaidOrdersFilter(fakeQuery, { search: "FT-1" });
assert.deepEqual(notCalls, [["paid_at", "is", null]]);
assert.equal(orCalls.length, 1);
assert.match(orCalls[0]!, /order_number\.ilike\.%FT-1%/);
assert.match(orCalls[0]!, /email\.ilike\.%FT-1%/);
assert.match(orCalls[0]!, /full_name\.ilike\.%FT-1%/);

console.log("admin-orders.test.ts: ok");
