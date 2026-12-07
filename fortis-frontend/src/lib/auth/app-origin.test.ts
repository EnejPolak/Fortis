import assert from "node:assert/strict";
import {
  getAuthEmailRedirectOrigin,
  getCheckoutReturnBase,
  isLocalAppHost,
  needsAuthHostNormalization,
  passwordResetRedirectTo,
  toCanonicalAuthHref,
  PASSWORD_RESET_PATH,
} from "@/lib/auth/app-origin";

assert.equal(isLocalAppHost("localhost"), true);
assert.equal(isLocalAppHost("127.0.0.1"), true);
assert.equal(isLocalAppHost("192.168.0.55"), true);
assert.equal(isLocalAppHost("www.fortisniche.com"), false);
assert.equal(isLocalAppHost("fortisniche.com"), false);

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

// Regression: apex vs www must normalize before OAuth so PKCE verifier
// cookies are written on the same host as /auth/callback (redirectTo).
assert.equal(
  getAuthEmailRedirectOrigin("https://fortisniche.com"),
  "https://www.fortisniche.com"
);
assert.equal(needsAuthHostNormalization("https://fortisniche.com"), true);
assert.equal(needsAuthHostNormalization("https://www.fortisniche.com"), false);
assert.equal(needsAuthHostNormalization("http://localhost:3000"), false);
assert.equal(
  toCanonicalAuthHref("https://fortisniche.com/prijava?next=%2Fracun"),
  "https://www.fortisniche.com/prijava?next=%2Fracun"
);
assert.equal(
  toCanonicalAuthHref("https://www.fortisniche.com/prijava?next=%2Fadmin%2F"),
  "https://www.fortisniche.com/prijava?next=%2Fadmin%2F"
);

if (prev === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
else process.env.NEXT_PUBLIC_SITE_URL = prev;

console.log("app-origin.test.ts: ok");
