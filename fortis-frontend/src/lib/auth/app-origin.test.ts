import assert from "node:assert/strict";
import {
  getAuthEmailRedirectOrigin,
  getCheckoutReturnBase,
  isLocalAppHost,
  passwordResetRedirectTo,
  PASSWORD_RESET_PATH,
} from "@/lib/auth/app-origin";

assert.equal(isLocalAppHost("localhost"), true);
assert.equal(isLocalAppHost("127.0.0.1"), true);
assert.equal(isLocalAppHost("192.168.0.55"), true);
assert.equal(isLocalAppHost("www.fortisniche.com"), false);

const prev = process.env.NEXT_PUBLIC_SITE_URL;
process.env.NEXT_PUBLIC_SITE_URL = "https://www.fortisniche.com";

assert.equal(
  getAuthEmailRedirectOrigin("https://www.fortisniche.com"),
  "https://www.fortisniche.com"
);
assert.equal(
  getAuthEmailRedirectOrigin("http://localhost:3000"),
  "http://localhost:3000"
);
assert.equal(
  passwordResetRedirectTo("https://www.fortisniche.com"),
  `https://www.fortisniche.com/auth/callback?next=${encodeURIComponent(PASSWORD_RESET_PATH)}`
);
// Deployed must never emit localhost when site URL is production.
assert.equal(
  getAuthEmailRedirectOrigin("https://www.fortisniche.com").includes("localhost"),
  false
);

assert.equal(
  getCheckoutReturnBase("http://localhost:3000"),
  "http://localhost:3000"
);
assert.equal(
  getCheckoutReturnBase("https://www.fortisniche.com"),
  "https://www.fortisniche.com"
);

if (prev === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
else process.env.NEXT_PUBLIC_SITE_URL = prev;

console.log("app-origin.test.ts: ok");
