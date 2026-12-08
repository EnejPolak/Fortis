/**
 * Two-customer + guest isolation against the shared Supabase project.
 * Creates disposable auth users / fixtures, verifies RLS + HTTP gates, then deletes them.
 *
 * Does not touch real customers. Does not reset inventory permanently.
 *
 *   npx tsx scripts/test-isolation.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

function loadEnv(file: string) {
  const env: Record<string, string> = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, "utf8").split(/\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    env[t.slice(0, i).trim()] = v;
  }
  return env;
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fileEnv = loadEnv(path.join(root, ".env.local"));
for (const [k, v] of Object.entries(fileEnv)) {
  if (!process.env[k]) process.env[k] = v;
}

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
function pass(name: string, detail?: string) {
  results.push({ name, ok: true, detail });
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
}
function fail(name: string, detail: string) {
  results.push({ name, ok: false, detail });
  console.error(`FAIL  ${name} — ${detail}`);
}
function block(name: string, detail: string) {
  results.push({ name, ok: false, detail: `BLOCKED: ${detail}` });
  console.warn(`BLOCK ${name} — ${detail}`);
}

function dbUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const password = process.env.SUPABASE_DB_PASSWORD?.trim();
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!password || !projectUrl) return null;
  const ref = new URL(projectUrl).hostname.split(".")[0];
  return `postgresql://postgres.${ref}:${encodeURIComponent(password)}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres`;
}

const stamp = Date.now();
const emailA = `fortis-iso-a-${stamp}@example.com`;
const emailB = `fortis-iso-b-${stamp}@example.com`;
const password = `IsoTest-${stamp}-Aa1!`;

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const base = process.env.AUDIT_BASE_URL?.trim() || "http://127.0.0.1:3000";

  if (!supabaseUrl || !serviceKey || !anonKey) {
    fail("preflight", "Supabase URL + service role + publishable/anon key required");
    process.exit(1);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const createdUserIds: string[] = [];
  const orderIds: string[] = [];
  const addressIds: string[] = [];
  const alertIds: string[] = [];
  let guestOrderNumber = "";
  let guestToken = "";

  try {
    const { data: userA, error: errA } = await admin.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Isolation A" },
    });
    if (errA || !userA.user) throw new Error(`create A: ${errA?.message}`);
    createdUserIds.push(userA.user.id);

    const { data: userB, error: errB } = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Isolation B" },
    });
    if (errB || !userB.user) throw new Error(`create B: ${errB?.message}`);
    createdUserIds.push(userB.user.id);
    pass("created_two_test_users");

    // Profiles + addresses via service role (fixtures)
    await admin.from("profiles").upsert([
      { id: userA.user.id, full_name: "Isolation A", phone: "+38640000001" },
      { id: userB.user.id, full_name: "Isolation B", phone: "+38640000002" },
    ]);

    const { data: addrA } = await admin
      .from("customer_addresses")
      .insert({
        user_id: userA.user.id,
        full_name: "Isolation A",
        line1: "Testna 1",
        city: "Ljubljana",
        postal_code: "1000",
        country: "SI",
        is_default: true,
      })
      .select("id")
      .single();
    if (addrA?.id) addressIds.push(addrA.id);

    const { data: addrB } = await admin
      .from("customer_addresses")
      .insert({
        user_id: userB.user.id,
        full_name: "Isolation B",
        line1: "Testna 2",
        city: "Ljubljana",
        postal_code: "1000",
        country: "SI",
        is_default: true,
      })
      .select("id")
      .single();
    if (addrB?.id) addressIds.push(addrB.id);

    // Paid order for A (account-visible) + pending guest order
    const { createOrderNumber, createGuestAccessToken, hashToken } =
      await import("../src/lib/commerce/order-number.ts");

    const orderNumA = createOrderNumber();
    const { data: orderA, error: orderAErr } = await admin
      .from("orders")
      .insert({
        order_number: orderNumA,
        user_id: userA.user.id,
        email: emailA,
        full_name: "Isolation A",
        fulfillment: "pickup",
        subtotal_cents: 1000,
        shipping_cents: 0,
        tax_cents: 0,
        total_cents: 1000,
        currency: "eur",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        paid_at: new Date().toISOString(),
      })
      .select("id, order_number")
      .single();
    if (orderAErr || !orderA) throw new Error(orderAErr?.message ?? "order A");
    orderIds.push(orderA.id);

    guestToken = createGuestAccessToken();
    const guestHash = await hashToken(guestToken);
    guestOrderNumber = createOrderNumber();
    const { data: guestOrder, error: guestErr } = await admin
      .from("orders")
      .insert({
        order_number: guestOrderNumber,
        email: `fortis-iso-guest-${stamp}@example.com`,
        full_name: "Isolation Guest",
        fulfillment: "pickup",
        subtotal_cents: 1000,
        shipping_cents: 0,
        tax_cents: 0,
        total_cents: 1000,
        currency: "eur",
        payment_status: "paid",
        fulfillment_status: "unfulfilled",
        paid_at: new Date().toISOString(),
        guest_access_token_hash: guestHash,
        guest_access_token_expires_at: new Date(
          Date.now() + 30 * 24 * 60 * 60 * 1000
        ).toISOString(),
      })
      .select("id")
      .single();
    if (guestErr || !guestOrder) throw new Error(guestErr?.message ?? "guest");
    orderIds.push(guestOrder.id);

    // Stock alert owned by A (service role insert — table not client-writable)
    const { data: alert } = await admin
      .from("stock_alert_subscriptions")
      .insert({
        email: emailA.toLowerCase(),
        user_id: userA.user.id,
        variant_id: "kinetic-mosaic:100ml",
        status: "active",
        confirm_token_hash: "iso-confirm-" + stamp,
        cancel_token_hash: "iso-cancel-" + stamp,
      })
      .select("id")
      .maybeSingle();
    if (alert?.id) alertIds.push(alert.id);

    // Sign in as A and B with anon clients
    async function sessionClient(email: string): Promise<SupabaseClient> {
      const c = createClient(supabaseUrl!, anonKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error } = await c.auth.signInWithPassword({ email, password });
      if (error) throw new Error(`signin ${email}: ${error.message}`);
      return c;
    }

    const clientA = await sessionClient(emailA);
    const clientB = await sessionClient(emailB);
    pass("authenticated_sessions");

    // --- Profiles ---
    const { data: profilesSeenByB } = await clientB
      .from("profiles")
      .select("id, full_name")
      .eq("id", userA.user.id);
    assert.equal((profilesSeenByB ?? []).length, 0);
    pass("b_cannot_read_a_profile");

    const { error: stealProfile } = await clientB
      .from("profiles")
      .update({ full_name: "Hacked" })
      .eq("id", userA.user.id);
    // RLS should block rows; verify A unchanged
    const { data: profileA } = await admin
      .from("profiles")
      .select("full_name")
      .eq("id", userA.user.id)
      .maybeSingle();
    assert.equal(profileA?.full_name, "Isolation A");
    pass("b_cannot_modify_a_profile", stealProfile?.message ?? "no row");

    // --- Addresses ---
    const { data: addrsSeenByB } = await clientB
      .from("customer_addresses")
      .select("id")
      .eq("user_id", userA.user.id);
    assert.equal((addrsSeenByB ?? []).length, 0);
    if (addrA?.id) {
      const { error: stealAddr } = await clientB
        .from("customer_addresses")
        .update({ line1: "Stolen" })
        .eq("id", addrA.id);
      const { data: addrCheck } = await admin
        .from("customer_addresses")
        .select("line1")
        .eq("id", addrA.id)
        .maybeSingle();
      assert.equal(addrCheck?.line1, "Testna 1");
      pass("b_cannot_modify_a_address", stealAddr?.message ?? "no row");
    } else {
      block("b_cannot_modify_a_address", "address A fixture missing");
    }

    // --- Orders ---
    const { data: ordersSeenByB } = await clientB
      .from("orders")
      .select("id, order_number")
      .eq("id", orderA.id);
    assert.equal((ordersSeenByB ?? []).length, 0);
    pass("b_cannot_read_a_order_by_id");

    const { data: ordersOwnA } = await clientA
      .from("orders")
      .select("id, order_number")
      .eq("id", orderA.id);
    assert.equal((ordersOwnA ?? []).length, 1);
    pass("a_can_read_own_order");

    // Parameter tampering: B requests A's order via status API
    const statusCross = await fetch(
      `${base}/api/orders/status?order=${encodeURIComponent(orderNumA)}`,
      { headers: { cookie: await cookieHeader(clientB) } }
    );
    // Without A's session matching user_id, should be 403 (B is authenticated but not owner; no guest token)
    assert.equal(statusCross.status, 403);
    pass("b_status_api_denied_for_a_order", `http=${statusCross.status}`);

    // Guest token required
    const guestBad = await fetch(
      `${base}/api/orders/status?order=${encodeURIComponent(guestOrderNumber)}&token=wrongtokenwrongtokenwrongtok12`
    );
    assert.equal(guestBad.status, 403);
    const guestOk = await fetch(
      `${base}/api/orders/status?order=${encodeURIComponent(guestOrderNumber)}&token=${encodeURIComponent(guestToken)}`
    );
    assert.equal(guestOk.status, 200);
    pass("guest_order_requires_correct_token");

    // Stock alerts: authenticated has no table grants — B cannot list/update
    const { data: alertsB, error: alertsBErr } = await clientB
      .from("stock_alert_subscriptions")
      .select("id")
      .eq("user_id", userA.user.id);
    assert.ok(
      (alertsB ?? []).length === 0,
      `B saw alerts: ${(alertsB ?? []).length} err=${alertsBErr?.message}`
    );
    pass("b_cannot_read_a_stock_alerts", alertsBErr?.message ?? "empty");

    // Admin mutation APIs as ordinary customer (POST — these routes have no public GET)
    const adminPosts: Array<{ path: string; body: Record<string, unknown> }> = [
      {
        path: "/api/admin/inventory",
        body: {
          variantId: "kinetic-mosaic:100ml",
          slug: "kinetic-mosaic",
          stockQuantity: 1,
          isActive: true,
          note: "isolation-probe",
        },
      },
      {
        path: "/api/admin/config",
        body: { deliveryEnabled: true, deliveryCents: 490 },
      },
      {
        path: "/api/admin/orders/fulfillment",
        body: { orderNumber: orderNumA, status: "ready_for_pickup" },
      },
      { path: "/api/admin/notifications/sample-order", body: {} },
      { path: "/api/admin/push/test", body: {} },
    ];
    for (const { path, body } of adminPosts) {
      const res = await fetch(`${base}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: base,
          cookie: await cookieHeader(clientA),
        },
        body: JSON.stringify(body),
      });
      assert.ok(
        res.status === 401 || res.status === 403,
        `${path} unexpected ${res.status}`
      );
    }
    // Admin pages redirect unauthenticated / non-admin
    for (const path of ["/admin", "/admin/narocila", "/admin/zaloga"]) {
      const res = await fetch(`${base}${path}`, { redirect: "manual" });
      assert.ok(
        res.status === 307 || res.status === 302 || res.status === 401,
        `${path} unexpected ${res.status}`
      );
    }
    pass("customer_denied_admin_apis");

    // Inventory RPCs revoked from authenticated
    const cs = dbUrl();
    if (cs) {
      const client = new pg.Client({
        connectionString: cs,
        ssl: { rejectUnauthorized: false },
      });
      await client.connect();
      try {
        const rpc = await client.query(`
          select
            has_function_privilege('authenticated', 'public.admin_adjust_stock(text, integer, uuid, text, integer)', 'EXECUTE') as admin_adjust,
            has_function_privilege('authenticated', 'public.reserve_stock_for_order(uuid, jsonb, timestamptz)', 'EXECUTE') as reserve,
            has_function_privilege('authenticated', 'public.release_stale_reservations(integer)', 'EXECUTE') as release_stale,
            has_table_privilege('authenticated', 'public.product_inventory', 'UPDATE') as inv_update,
            has_table_privilege('authenticated', 'public.product_inventory', 'SELECT') as inv_select
        `);
        assert.equal(rpc.rows[0].admin_adjust, false);
        assert.equal(rpc.rows[0].reserve, false);
        assert.equal(rpc.rows[0].release_stale, false);
        assert.equal(rpc.rows[0].inv_update, false);
        pass(
          "authenticated_inventory_rpc_grants_revoked",
          `select=${rpc.rows[0].inv_select}`
        );

        // Effective RLS: set role and try select other user's order
        await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
          userB.user.id,
        ]);
        await client.query(`select set_config('request.jwt.claim.role', 'authenticated', true)`);
        // Supabase uses auth.uid() from JWT — pooler may need auth.uid mock; verify policies exist
        const policies = await client.query(`
          select policyname, tablename from pg_policies
          where schemaname='public'
            and tablename in ('orders','profiles','customer_addresses')
          order by tablename, policyname
        `);
        assert.ok(
          policies.rows.some((r) => r.policyname === "orders_select_own")
        );
        assert.ok(policies.rows.some((r) => r.tablename === "profiles"));
        assert.ok(
          policies.rows.some((r) => r.tablename === "customer_addresses")
        );
        pass("rls_policies_present", `${policies.rows.length} policies`);
      } finally {
        await client.end();
      }
    } else {
      block("authenticated_inventory_rpc_grants_revoked", "no DATABASE_URL");
    }

    // Cart API isolation: A PUT then B GET should not see A's lines without B auth cart
    const cartPut = await fetch(`${base}/api/cart`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Origin: base,
        cookie: await cookieHeader(clientA),
      },
      body: JSON.stringify({
        lines: [
          {
            variantId: "kinetic-mosaic:100ml",
            slug: "kinetic-mosaic",
            quantity: 1,
          },
        ],
      }),
    });
    assert.equal(cartPut.status, 200, `cart put ${cartPut.status}`);
    const cartB = await fetch(`${base}/api/cart`, {
      headers: { cookie: await cookieHeader(clientB) },
    });
    const bodyB = (await cartB.json()) as { lines?: unknown[] };
    const hasMosaic = JSON.stringify(bodyB).includes("kinetic-mosaic");
    assert.equal(hasMosaic, false);
    pass("b_cart_does_not_include_a_lines");
  } catch (error) {
    fail("isolation_run", error instanceof Error ? error.message : String(error));
  } finally {
    // Cleanup fixtures only
    try {
      if (alertIds.length) {
        await admin.from("stock_alert_subscriptions").delete().in("id", alertIds);
      }
      if (orderIds.length) {
        await admin.from("order_items").delete().in("order_id", orderIds);
        await admin.from("orders").delete().in("id", orderIds);
      }
      if (addressIds.length) {
        await admin.from("customer_addresses").delete().in("id", addressIds);
      }
      for (const id of createdUserIds) {
        await admin.from("profiles").delete().eq("id", id);
        await admin.from("carts").delete().eq("user_id", id);
        await admin.auth.admin.deleteUser(id);
      }
      pass("cleanup_fixtures");
    } catch (error) {
      fail(
        "cleanup_fixtures",
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  const failed = results.filter((r) => !r.ok && !r.detail?.startsWith("BLOCKED"));
  const blocked = results.filter((r) => r.detail?.startsWith("BLOCKED"));
  console.log(
    `\nSummary: ${results.filter((r) => r.ok).length} pass, ${failed.length} fail, ${blocked.length} blocked`
  );
  if (failed.length) process.exit(1);
}

async function cookieHeader(client: SupabaseClient): Promise<string> {
  const { data } = await client.auth.getSession();
  const session = data.session;
  if (!session?.access_token) return "";
  const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
  const name = `sb-${ref}-auth-token`;
  // @supabase/ssr stores the session JSON (chunked when large).
  const raw = JSON.stringify(session);
  const chunkSize = 3180;
  if (raw.length <= chunkSize) {
    return `${name}=${encodeURIComponent(raw)}`;
  }
  const chunks: string[] = [];
  for (let i = 0; i < raw.length; i += chunkSize) {
    chunks.push(raw.slice(i, i + chunkSize));
  }
  return chunks
    .map((c, i) => `${name}.${i}=${encodeURIComponent(c)}`)
    .join("; ");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
