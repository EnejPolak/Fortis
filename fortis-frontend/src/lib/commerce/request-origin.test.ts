/**
 * CSRF / Origin allowlist tests.
 * Run: npx tsx src/lib/commerce/request-origin.test.ts
 */

import assert from "node:assert/strict";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";

function req(headers: Record<string, string>) {
  return new Request("http://example.test/api/checkout/create-session", {
    method: "POST",
    headers,
  });
}

function setEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

async function run() {
  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  const prevDev = process.env.DEV_CSRF_ALLOWED_ORIGINS;
  const prevVercel = process.env.VERCEL_ENV;

  setEnv("NEXT_PUBLIC_SITE_URL", "https://www.fortisniche.com");
  setEnv("VERCEL_ENV", undefined);
  setEnv(
    "DEV_CSRF_ALLOWED_ORIGINS",
    "http://192.168.0.55:3000,http://localhost:3000,http://127.0.0.1:3000"
  );

  // tsx / next test runs are typically NODE_ENV=development already.
  {
    const ok = assertSameOriginMutation(
      req({ Origin: "https://www.fortisniche.com" })
    );
    assert.equal(ok.ok, true, "canonical site origin allowed");
  }

  {
    const ok = assertSameOriginMutation(
      req({ Origin: "http://192.168.0.55:3000" })
    );
    assert.equal(ok.ok, true, "LAN origin on allowlist");
  }

  {
    const ok = assertSameOriginMutation(
      req({ Origin: "http://localhost:3000" })
    );
    assert.equal(ok.ok, true, "localhost on allowlist");
  }

  {
    const bad = assertSameOriginMutation(
      req({ Origin: "https://evil.example" })
    );
    assert.equal(bad.ok, false);
    if (!bad.ok) {
      assert.equal(bad.error, "Neveljaven izvor zahtevka.");
      assert.ok(bad.debug);
      assert.equal(bad.debug?.received, "https://evil.example");
      assert.ok(bad.debug?.allowed.includes("http://192.168.0.55:3000"));
    }
  }

  {
    const bad = assertSameOriginMutation(
      req({ Origin: "http://192.168.0.99:3000" })
    );
    assert.equal(bad.ok, false, "other LAN IP rejected");
  }

  {
    const bad = assertSameOriginMutation(
      req({ Origin: "http://192.168.0.55:4000" })
    );
    assert.equal(bad.ok, false, "wrong port rejected");
  }

  // Production gate uses VERCEL_ENV=production (ignores DEV allowlist).
  setEnv("VERCEL_ENV", "production");
  {
    const bad = assertSameOriginMutation(
      req({ Origin: "http://192.168.0.55:3000" })
    );
    assert.equal(bad.ok, false, "LAN blocked when VERCEL_ENV=production");
    if (!bad.ok) assert.equal(bad.debug, undefined);
  }
  {
    const ok = assertSameOriginMutation(
      req({ Origin: "https://www.fortisniche.com" })
    );
    assert.equal(ok.ok, true, "canonical still allowed in production");
  }

  setEnv("NEXT_PUBLIC_SITE_URL", prevSite);
  setEnv("DEV_CSRF_ALLOWED_ORIGINS", prevDev);
  setEnv("VERCEL_ENV", prevVercel);

  console.log("request-origin.test.ts: ok");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
