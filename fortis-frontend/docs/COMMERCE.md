# FORTIS Niche Atelier — commerce setup

## Stack

- Next.js App Router (API routes under `src/app/api`)
- Supabase Auth + PostgreSQL (service role for checkout/inventory/webhooks)
- Stripe Checkout Sessions (`ui_mode: elements`) + Payment Element on `/checkout` (Blagajna)
- Signed webhooks remain the authority for payment and inventory
- Resend for transactional email (outbox + retry)

Catalogue copy and base prices live in Postgres (`brands`, `products`, `product_variants`) after `007` + `npm run db:seed-catalog`. There is no runtime `parfum-prices.ts` — prices are edited in admin or via `scripts/data/variant-prices.json` + `npm run db:sync-prices`.
Authoritative sellable stock lives in `product_inventory` (`unit_cents` override optional; null = use catalogue variant price).

## Migrations

```bash
npm run db:migrate          # 003 → … → 008
ONLY=008 npm run db:migrate # when earlier migrations already applied
npm run db:seed-inventory   # missing variants → stock_quantity=0 (no overwrite)
npm run test:inventory-flow
npm run test:stock-alerts   # requires EMAIL_TEST_RECIPIENT + DB
```

SQL files:

1. `supabase/migrations/003_perfume_commerce.sql`
2. `supabase/migrations/004_commerce_hardening.sql`
3. `supabase/migrations/005_inventory_rls_hardening.sql`
4. `supabase/migrations/006_admin_allowlist_guard.sql`
5. `supabase/migrations/007_catalog_tables.sql`
6. `supabase/migrations/008_stock_alerts.sql` — back-in-stock subscriptions + jobs

Do **not** invent production stock. Enter real counts in `/admin/zaloga`, for example:

```sql
insert into public.product_inventory (variant_id, slug, stock_quantity, is_active)
values ('kinetic-aura:100ml', 'kinetic-aura', 3, true)
on conflict (variant_id) do update
set stock_quantity = excluded.stock_quantity, is_active = true;
```

Without an inventory row, checkout refuses the line (never unlimited).

Grant admin access:

```sql
update public.profiles set is_admin = true
where id = (select id from auth.users where email = 'you@example.com');
```

Or set `ADMIN_EMAILS` (bootstrap allowlist).

## Stripe

1. Use **test** keys (`pk_test_` / `sk_test_`, or restricted `rk_test_`) until go-live. Do not switch this integration to live keys as part of checkout UI work.
2. `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` and `STRIPE_SECRET_KEY` must be the same mode (both test or both live). Checkout refuses to start when they differ. The page shows **Testno plačilo — znesek ne bo zaračunan.** only when the server secret is a test key.
3. Webhook endpoint: `POST /api/webhooks/stripe`
4. Events: `checkout.session.completed`, `checkout.session.expired`,
   `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
   `payment_intent.succeeded`, `payment_intent.payment_failed`
5. Set `STRIPE_WEBHOOK_SECRET` from the Stripe Dashboard (or `stripe listen`).

`/checkout` (Blagajna) mounts Stripe’s Payment Element. The server still creates the Checkout Session, prices every line from the database, and reserves stock. Card numbers stay in Stripe’s fields. The return URL is **not** proof of payment — `/narocilo/potrditev` polls `/api/orders/status`.

Repeated submits reuse an open Elements session when the cart and total are unchanged. A changed cart expires the previous session and releases its reservation before a new one is created. A paid order is never reused for a different cart.

## Email (Resend)

1. Set `RESEND_API_KEY` and `EMAIL_FROM` (verified domain).
2. Messages are written to `email_outbox` (deduped by `dedupe_key`, e.g. `order_paid:{orderId}`, `merchant_order_paid:{orderId}`).
3. Paid-order confirmation HTML is rendered from immutable `order_items` snapshots after the webhook marks the order paid. It is an order confirmation, not a legal invoice — no PDF attachment yet.
4. Merchant alerts use `MERCHANT_ORDER_EMAIL` (same outbox + Resend). `EMAIL_TEST_RECIPIENT` redirects merchant mail too and prefixes the subject with the intended recipient.
5. Cron `/api/cron/commerce` retries failed/pending rows.
6. Missing credentials → row stays `pending` (recoverable; not falsely marked sent).
7. Optional: `NEXT_PUBLIC_FORTIS_LOGO_URL` (public HTTPS) for the email logo; otherwise the renderer uses the public Supabase `catalog/brand/fortis-niche-logo.png` object when `NEXT_PUBLIC_SUPABASE_URL` is set, or a text wordmark.
8. Local HTML preview (no send): `npx tsx scripts/preview-order-email.ts` → `tmp/order-email-previews/`.

## Admin Web Push (paid orders)

1. Migrate: `ONLY=009 npm run db:migrate`
2. Generate VAPID once: `npm run vapid:generate` → set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
3. In `/admin/nastavitve` → **Omogoči obvestila** (permission only after click). iOS requires Add to Home Screen first.
4. Jobs live in `push_outbox` with dedupe `order_paid:{orderId}:{subscriptionId}`. Webhook enqueues only; cron/worker sends.
5. Local drain: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/commerce`
6. Delivery is at-least-once best-effort (provider + OS). Tags reduce duplicate banners; exactly-once is not claimed.
7. Logout disables the device subscription server-side and unsubscribes in the browser.
8. Test action sends only to the requesting admin’s device (no order, no merchant email).

## Back-in-stock alerts

- Storefront: sold-out published variants show **Obvesti me** (`PurchaseBlock` + dialog).
- Subscriptions target an exact `variant_id` (`stock_alert_subscriptions`).
- Guests / unverified emails receive a confirmation message; matching verified account emails activate immediately.
- Restock jobs (`stock_alert_jobs`) are enqueued on admin stock adjust, reservation release, product publish, and cron reconcile — never from a DB trigger.
- Cron processes jobs → outbox → Resend. Subscription becomes `notified` only after the provider accepts the send.
- If stock sells out again before delivery, the outbox row is deferred (`pending`), not sent stale.
- Admin: `/admin/zaloga` shows waiting counts; `/admin/zaloga/obvestila/[variantId]` lists states (ADMIN_EMAILS only).
- Account: `/racun/obvestila` lists the signed-in customer’s own subscriptions.
- These alerts are not marketing / newsletter opt-ins.

Deploy checklist:

1. `ONLY=008 npm run db:migrate`
2. `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `NEXT_PUBLIC_SITE_URL`
3. Keep `EMAIL_TEST_RECIPIENT` set until go-live
4. Schedule `GET /api/cron/commerce` (Hobby: once daily in `vercel.json`; Pro: every 10–15 minutes)

## Cron

Protect with `CRON_SECRET`:

```
Authorization: Bearer $CRON_SECRET
GET /api/cron/commerce
```

Releases stale inventory reservations, reconciles/processes stock-alert jobs, and drains the email outbox.

Vercel Hobby allows only one cron run per day (`0 4 * * *` in `vercel.json`). On Pro, you can tighten to every 10–15 minutes.

## Delivery

Pickup is always available (0 €). Delivery requires `NEXT_PUBLIC_DELIVERY_CENTS`
(and/or admin `store_config`). Address fields are required when delivery is chosen.

Tax rates are **not** invented — `tax_cents` stays 0 until configured separately.

## Local verification

```bash
npm run test:commerce
npm run build
```

Stripe test mode only — never charge live cards from this setup task.
