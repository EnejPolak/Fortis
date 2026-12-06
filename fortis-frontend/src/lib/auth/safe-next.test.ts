import assert from "node:assert/strict";
import { authCallbackPath, safeAuthNextPath } from "@/lib/auth/safe-next";

assert.equal(safeAuthNextPath("/checkout"), "/checkout");
assert.equal(safeAuthNextPath("/admin/"), "/admin/");
assert.equal(safeAuthNextPath("/racun/narocila"), "/racun/narocila");
assert.equal(safeAuthNextPath(null), "/racun");
assert.equal(safeAuthNextPath(""), "/racun");
assert.equal(safeAuthNextPath("https://evil.example/phish"), "/racun");
assert.equal(safeAuthNextPath("//evil.example"), "/racun");
assert.equal(safeAuthNextPath("/\\evil"), "/racun");
assert.equal(safeAuthNextPath("checkout"), "/racun");
assert.equal(
  safeAuthNextPath("/%2f%2fevil.example"),
  "/racun"
);
assert.equal(
  authCallbackPath("/checkout"),
  "/auth/callback?next=%2Fcheckout"
);

console.log("safe-next.test.ts: ok");
