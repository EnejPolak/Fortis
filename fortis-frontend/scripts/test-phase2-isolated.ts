/**
 * Isolated Phase 2 commerce tests.
 * Uses a throwaway local Postgres database. Never connects to production.
 *
 *   npx tsx scripts/test-phase2-isolated.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ISOLATED_URL =
  process.env.FORTIS_ISOLATED_DATABASE_URL?.trim() ||
  "postgresql://postgres:fortis_phase2_isolated@127.0.0.1:55432/fortis_phase2";

if (/supabase\.co|pooler\.supabase\.com|fortisniche/i.test(ISOLATED_URL)) {
  throw new Error("Refusing to run isolated tests against a remote/production database.");
}

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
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

async function applySchema(client: pg.Client) {
  await client.query(`
    do $$
    begin
      create role anon;
    exception when duplicate_object then null;
    end $$;
    do $$
    begin
      create role authenticated;
    exception when duplicate_object then null;
    end $$;
    do $$
    begin
      create role service_role;
    exception when duplicate_object then null;
    end $$;
  `);

  await client.query(`
    drop table if exists public.commerce_cron_lease cascade;
    drop table if exists public.rate_limit_buckets cascade;
    drop table if exists public.stock_movements cascade;
    drop table if exists public.inventory_reservations cascade;
    drop table if exists public.order_items cascade;
    drop table if exists public.processed_stripe_events cascade;
    drop table if exists public.orders cascade;
    drop table if exists public.product_inventory cascade;
    drop function if exists public.reserve_stock_for_order(uuid, jsonb, timestamptz);
    drop function if exists public.commit_reservations_for_order(uuid);
    drop function if exists public.release_reservations_for_order(uuid, text);
    drop function if exists public.release_stale_reservations(integer);
    drop function if exists public.consume_rate_limit(text, integer, integer);
    drop function if exists public.try_acquire_commerce_cron_lease(text, integer);
    drop function if exists public.release_commerce_cron_lease(text);
  `);

  await client.query(`
    create table public.product_inventory (
      variant_id text primary key,
      slug text not null,
      stock_quantity integer not null default 0 check (stock_quantity >= 0),
      is_active boolean not null default true,
      updated_at timestamptz not null default now()
    );

    create table public.orders (
      id uuid primary key default gen_random_uuid(),
      order_number text not null unique,
      email text not null,
      payment_status text not null default 'pending',
      reservation_expires_at timestamptz,
      updated_at timestamptz not null default now()
    );

    create table public.order_items (
      id uuid primary key default gen_random_uuid(),
      order_id uuid not null references public.orders (id) on delete cascade,
      variant_id text not null,
      slug text not null,
      quantity integer not null
    );

    create table public.inventory_reservations (
      id uuid primary key default gen_random_uuid(),
      order_id uuid not null references public.orders (id) on delete cascade,
      variant_id text not null references public.product_inventory (variant_id),
      quantity integer not null check (quantity > 0),
      status text not null default 'active'
        check (status in ('active', 'committed', 'released', 'expired')),
      expires_at timestamptz not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create unique index inventory_reservations_active_order_variant_uidx
      on public.inventory_reservations (order_id, variant_id)
      where status = 'active';

    create table public.stock_movements (
      id uuid primary key default gen_random_uuid(),
      variant_id text not null references public.product_inventory (variant_id),
      delta integer not null,
      reason text not null,
      order_id uuid references public.orders (id) on delete set null,
      note text,
      created_at timestamptz not null default now()
    );

    create table public.processed_stripe_events (
      event_id text primary key,
      processed_at timestamptz not null default now()
    );
  `);

  await client.query(read("supabase/migrations/014_reserve_stock_idempotent.sql"));
  await client.query(`
    create or replace function public.commit_reservations_for_order(p_order_id uuid)
    returns void language plpgsql as $$
    begin
      update public.inventory_reservations
      set status = 'committed', updated_at = now()
      where order_id = p_order_id and status = 'active';
    end;
    $$;

    create or replace function public.release_reservations_for_order(
      p_order_id uuid,
      p_reason text default 'release'
    ) returns void language plpgsql as $$
    declare
      rec record;
      new_status text;
    begin
      new_status := case when p_reason = 'expired' then 'expired' else 'released' end;
      for rec in
        select id, variant_id, quantity
        from public.inventory_reservations
        where order_id = p_order_id and status = 'active'
        for update
      loop
        update public.product_inventory
        set stock_quantity = stock_quantity + rec.quantity, updated_at = now()
        where variant_id = rec.variant_id;
        update public.inventory_reservations
        set status = new_status, updated_at = now()
        where id = rec.id;
      end loop;
    end;
    $$;
  `);
  await client.query(`
    create or replace function public.release_stale_reservations(p_limit integer default 100)
    returns integer
    language plpgsql
    as $$
    declare
      oid uuid;
      n integer := 0;
      pay text;
    begin
      for oid in
        select distinct r.order_id
        from public.inventory_reservations r
        join public.orders o on o.id = r.order_id
        where r.status = 'active'
          and r.expires_at < now()
          and o.payment_status not in ('paid', 'processing')
        limit p_limit
      loop
        select payment_status into pay from public.orders where id = oid for update;
        if pay = 'paid' then
          perform public.commit_reservations_for_order(oid);
        elsif pay = 'processing' then
          null;
        else
          perform public.release_reservations_for_order(oid, 'expired');
          update public.orders
          set payment_status = case
                when payment_status = 'pending' then 'cancelled'
                else payment_status
              end,
              updated_at = now()
          where id = oid
            and payment_status = 'pending';
        end if;
        n := n + 1;
      end loop;
      return n;
    end;
    $$;
  `);
  await client.query(read("supabase/migrations/021_distributed_rate_limit.sql"));
  await client.query(read("supabase/migrations/022_commerce_cron_lease.sql"));
}

async function stockOf(client: pg.Client, variantId: string) {
  const { rows } = await client.query(
    `select stock_quantity from public.product_inventory where variant_id = $1`,
    [variantId]
  );
  return Number(rows[0]?.stock_quantity ?? -1);
}

async function main() {
  const admin = new pg.Client({ connectionString: ISOLATED_URL });
  await admin.connect();
  await applySchema(admin);

  const variantId = "phase2-last-item:50ml";
  const slug = "phase2-last-item";

  try {
    await admin.query(
      `insert into public.product_inventory (variant_id, slug, stock_quantity)
       values ($1, $2, 1)`,
      [variantId, slug]
    );

    const orderA = (
      await admin.query(
        `insert into public.orders (order_number, email) values ('P2-A', 'a@example.test') returning id`
      )
    ).rows[0].id as string;
    const orderB = (
      await admin.query(
        `insert into public.orders (order_number, email) values ('P2-B', 'b@example.test') returning id`
      )
    ).rows[0].id as string;

    const clientA = new pg.Client({ connectionString: ISOLATED_URL });
    const clientB = new pg.Client({ connectionString: ISOLATED_URL });
    await clientA.connect();
    await clientB.connect();

    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const reserveSql = `select public.reserve_stock_for_order($1::uuid, $2::jsonb, $3::timestamptz)`;
    const items = JSON.stringify([{ variant_id: variantId, quantity: 1 }]);

    const raced = await Promise.allSettled([
      clientA.query(reserveSql, [orderA, items, expires]),
      clientB.query(reserveSql, [orderB, items, expires]),
    ]);
    await clientA.end();
    await clientB.end();

    const fulfilled = raced.filter((r) => r.status === "fulfilled").length;
    const rejected = raced.filter((r) => r.status === "rejected");
    const remaining = await stockOf(admin, variantId);
    const active = Number(
      (
        await admin.query(
          `select count(*)::int as n from public.inventory_reservations where variant_id = $1 and status = 'active'`,
          [variantId]
        )
      ).rows[0].n
    );

    assert.equal(fulfilled, 1, "exactly one concurrent last-item reservation must succeed");
    assert.equal(rejected.length, 1, "the losing checkout must fail");
    assert.match(
      String((rejected[0] as PromiseRejectedResult).reason?.message ?? ""),
      /INSUFFICIENT_STOCK/
    );
    assert.equal(remaining, 0);
    assert.equal(active, 1);
    pass("concurrent_last_item_reservation", "1 success, 1 INSUFFICIENT_STOCK, stock=0");

    const winner = (
      await admin.query(
        `select order_id from public.inventory_reservations where variant_id = $1 and status = 'active'`,
        [variantId]
      )
    ).rows[0].order_id as string;

    await admin.query(`select public.commit_reservations_for_order($1::uuid)`, [winner]);
    await admin.query(`select public.commit_reservations_for_order($1::uuid)`, [winner]);
    assert.equal(await stockOf(admin, variantId), 0);
    const committed = Number(
      (
        await admin.query(
          `select count(*)::int as n from public.inventory_reservations where order_id = $1 and status = 'committed'`,
          [winner]
        )
      ).rows[0].n
    );
    assert.equal(committed, 1);
    pass("duplicate_commit_does_not_restock_or_double_commit");

    await admin.query(
      `insert into public.processed_stripe_events (event_id) values ('evt_phase2_dup')`
    );
    let duplicateBlocked = false;
    try {
      await admin.query(
        `insert into public.processed_stripe_events (event_id) values ('evt_phase2_dup')`
      );
    } catch (err) {
      duplicateBlocked = /duplicate key|unique/i.test(
        err instanceof Error ? err.message : String(err)
      );
    }
    assert.equal(duplicateBlocked, true);
    assert.equal(await stockOf(admin, variantId), 0);
    pass("duplicate_webhook_event_id_rejected");

    await admin.query(
      `update public.product_inventory set stock_quantity = 1 where variant_id = $1`,
      [variantId]
    );
    const expireOrder = (
      await admin.query(
        `insert into public.orders (order_number, email, payment_status)
         values ('P2-EXP', 'exp@example.test', 'pending') returning id`
      )
    ).rows[0].id as string;
    await admin.query(reserveSql, [
      expireOrder,
      items,
      new Date(Date.now() - 60_000).toISOString(),
    ]);
    assert.equal(await stockOf(admin, variantId), 0);
    const released = (
      await admin.query(`select public.release_stale_reservations(10) as n`)
    ).rows[0].n;
    assert.equal(Number(released), 1);
    assert.equal(await stockOf(admin, variantId), 1);
    const expiredStatus = (
      await admin.query(
        `select status from public.inventory_reservations where order_id = $1`,
        [expireOrder]
      )
    ).rows[0].status;
    assert.equal(expiredStatus, "expired");
    pass("reservation_expiry_restores_last_item");

    await admin.query(
      `update public.product_inventory set stock_quantity = 1 where variant_id = $1`,
      [variantId]
    );
    const processingOrder = (
      await admin.query(
        `insert into public.orders (order_number, email, payment_status)
         values ('P2-PROC', 'proc@example.test', 'processing') returning id`
      )
    ).rows[0].id as string;
    await admin.query(reserveSql, [
      processingOrder,
      items,
      new Date(Date.now() - 60_000).toISOString(),
    ]);
    const held = (
      await admin.query(`select public.release_stale_reservations(10) as n`)
    ).rows[0].n;
    assert.equal(Number(held), 0);
    assert.equal(await stockOf(admin, variantId), 0);
    pass("processing_hold_blocks_stale_release");

    const key = "checkout:isolatedphase2testhash01";
    const first = (
      await admin.query(`select * from public.consume_rate_limit($1, 2, 60000)`, [key])
    ).rows[0];
    const second = (
      await admin.query(`select * from public.consume_rate_limit($1, 2, 60000)`, [key])
    ).rows[0];
    const third = (
      await admin.query(`select * from public.consume_rate_limit($1, 2, 60000)`, [key])
    ).rows[0];
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(third.ok, false);
    pass("distributed_rate_limit_is_atomic_across_connections");

    await admin.query(
      `insert into public.rate_limit_buckets (bucket_key, hit_count, reset_at)
       values ('expired:cleanupkey0001', 9, now() - interval '2 minutes')`
    );
    await admin.query(`select * from public.consume_rate_limit($1, 5, 60000)`, [
      "checkout:cleanupprobe0001",
    ]);
    const expiredLeft = Number(
      (
        await admin.query(
          `select count(*)::int as n from public.rate_limit_buckets where bucket_key = 'expired:cleanupkey0001'`
        )
      ).rows[0].n
    );
    assert.equal(expiredLeft, 0);
    pass("expired_rate_limit_buckets_are_deleted");

    const leaseA = (
      await admin.query(
        `select public.try_acquire_commerce_cron_lease('cron:owner-aaaa', 120) as ok`
      )
    ).rows[0].ok;
    const leaseB = (
      await admin.query(
        `select public.try_acquire_commerce_cron_lease('cron:owner-bbbb', 120) as ok`
      )
    ).rows[0].ok;
    assert.equal(leaseA, true);
    assert.equal(leaseB, false);
    await admin.query(`select public.release_commerce_cron_lease('cron:owner-aaaa')`);
    const leaseC = (
      await admin.query(
        `select public.try_acquire_commerce_cron_lease('cron:owner-bbbb', 120) as ok`
      )
    ).rows[0].ok;
    assert.equal(leaseC, true);
    pass("cron_lease_blocks_overlap_until_release");

    const inventorySrc = read("src/app/api/admin/inventory/route.ts");
    const revalidateSrc = read("src/lib/catalog/revalidate-catalog.ts");
    assert.match(inventorySrc, /revalidateStorefrontStock\(data\.slug\)/);
    assert.match(inventorySrc, /revalidatePublicCatalog\(data\.slug\)/);
    assert.doesNotMatch(
      revalidateSrc.slice(revalidateSrc.indexOf("export function revalidateStorefrontStock")),
      /\/parfum\/\[slug\]/
    );
    pass("admin_stock_and_price_invalidation_are_slug_scoped");
  } catch (err) {
    fail("isolated_suite", err instanceof Error ? err.message : String(err));
  } finally {
    await admin.end();
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    process.exitCode = 1;
  } else {
    console.log(`phase2 isolated tests: ${results.length} passed`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
