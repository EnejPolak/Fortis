import assert from "node:assert/strict";
import { perfumeCountLabel, unitCountLabel, unitWord } from "@/lib/sl-plural";

assert.equal(perfumeCountLabel(1), "1 parfum");
assert.equal(perfumeCountLabel(2), "2 parfuma");
assert.equal(perfumeCountLabel(3), "3 parfumi");
assert.equal(perfumeCountLabel(4), "4 parfumi");
assert.equal(perfumeCountLabel(5), "5 parfumov");
assert.equal(perfumeCountLabel(83), "83 parfumi");
assert.equal(perfumeCountLabel(21), "21 parfum");
assert.equal(perfumeCountLabel(22), "22 parfuma");
assert.equal(perfumeCountLabel(11), "11 parfumov");
assert.equal(perfumeCountLabel(0), "0 parfumov");
assert.equal(unitWord(1), "kos");
assert.equal(unitWord(2), "kosa");
assert.equal(unitCountLabel(1), "1 kos");
assert.equal(unitCountLabel(5), "5 kosov");
console.log("sl-plural.test.ts: ok");
