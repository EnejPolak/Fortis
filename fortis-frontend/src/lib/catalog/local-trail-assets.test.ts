import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TRAIL_LOGO_URLS } from "@/data/trail-logos";

assert.ok(TRAIL_LOGO_URLS.every((url) => url.startsWith("/Trail/")));
assert.ok(TRAIL_LOGO_URLS.every((url) => !url.includes("supabase.co")));
assert.deepEqual([...TRAIL_LOGO_URLS], [
  "/Trail/Kinetic.webp",
  "/Trail/Baruti.webp",
  "/Trail/Bepolar.webp",
  "/Trail/Headspace.webp",
  "/Trail/Hedonik.webp",
  "/Trail/Meo.webp",
  "/Trail/Almosthuman.webp",
  "/Trail/Spiritica.webp",
  "/Trail/FrenchCowboy.webp",
  "/Trail/zoologist.webp",
  "/Trail/Art-Brut.webp",
  "/Trail/FLORAMARA-LOGO.webp",
  "/Trail/nuit-vagabonde.webp",
  "/Trail/Casati.webp",
  "/Trail/Baron-Filou.webp",
]);

const publicDir = path.join(__dirname, "../../../public");
for (const url of TRAIL_LOGO_URLS) {
  const file = path.join(publicDir, url);
  assert.ok(fs.existsSync(file), `missing local trail asset ${url}`);
}

console.log("local trail asset tests passed");
