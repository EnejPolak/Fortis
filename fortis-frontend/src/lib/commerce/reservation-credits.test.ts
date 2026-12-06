import assert from "node:assert/strict";
import {
  applyReservationCredits,
  mergeReservationCredits,
} from "@/lib/commerce/reservation-credits";

function testApplyCredits() {
  assert.equal(applyReservationCredits(0, 1), 1);
  assert.equal(applyReservationCredits(2, 1), 3);
  assert.equal(applyReservationCredits(0, undefined), 0);
  assert.equal(applyReservationCredits(-1, 2), 2);
}

function testMergeCredits() {
  const merged = mergeReservationCredits(
    { a: 1, b: 2 },
    { b: 1, c: 3 },
    null,
    undefined
  );
  assert.deepEqual(merged, { a: 1, b: 3, c: 3 });
}

testApplyCredits();
testMergeCredits();
console.log("reservation-credits.test.ts: ok");
