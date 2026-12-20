import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "../../..");
const sw = fs.readFileSync(path.join(root, "public/admin/sw.js"), "utf8");
const offline = fs.readFileSync(path.join(root, "public/admin/offline.html"), "utf8");
const register = fs.readFileSync(
  path.join(root, "src/components/admin/AdminPwaRegister.tsx"),
  "utf8"
);

assert.match(sw, /scope must remain \/admin\//);
assert.match(sw, /fortis-admin-static-v5/);
assert.match(sw, /\/admin\/offline\.html/);
assert.match(sw, /networkOnlyAdmin/);
assert.match(sw, /Never put in Cache Storage/);
assert.match(sw, /caches\.match\("\/admin\/offline\.html"\)/);
assert.match(sw, /isPrivateOrMutablePath/);
assert.match(sw, /Do not skipWaiting here/);
assert.match(register, /register\("\/admin\/sw\.js", \{ scope: "\/admin\/" \}\)/);
assert.match(offline, /internet|povezav|offline|povezavo/i);

const manifestPath = path.join(root, "public/admin/manifest.webmanifest");
assert.equal(fs.existsSync(manifestPath), true);
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
  start_url?: string;
  scope?: string;
};
assert.equal(manifest.scope, "/admin/");
assert.ok(String(manifest.start_url ?? "").startsWith("/admin"));

console.log("admin-pwa.test.ts: ok");
