# FORTIS Admin dashboard & PWA

## Access

- Server gate: `ADMIN_EMAILS` only (`src/lib/commerce/admin.ts`).
- `profiles.is_admin` cannot grant access outside the allowlist.
- Routes under `/admin/*` redirect unauthenticated users to `/prijava?next=/admin/`.
- Installing the PWA never grants access; session cookies still required.

## Sections

| Route | Purpose |
|-------|---------|
| `/admin/` | Pregled — real counts from DB (0 / empty OK) |
| `/admin/narocila` | Orders + filters; detail with **read-only payment** |
| `/admin/zaloga` | Stock / SKU / price override + reservations + waiting alert counts |
| `/admin/zaloga/obvestila/[variantId]` | Back-in-stock subscriptions by state (no bulk mail) |
| `/admin/izdelki` | DB catalog list + editor (draft/published/archived, variants, images, Izbor Fortis) |
| `/admin/znamke` | Brand management |
| `/admin/nastavitve` | Fulfillment config, integrations, **Namesti aplikacijo** |

### Catalog ops

```bash
ONLY=007 npm run db:migrate
npm run db:seed-catalog   # idempotent; skips admin-revised rows
```

## Admin-only PWA

- Name / short_name: **Fortis Admin** · `id` / `start_url` / `scope`: `/admin/`
- Manifest: `/admin/manifest.webmanifest` (linked **only** from admin layout metadata)
- Service worker: `/admin/sw.js` registered with `{ scope: "/admin/" }` only from admin layout
- Offline page: `/admin/offline.html` — no private data
- Icons: `/admin/icons/` (192, 512, maskable, Apple touch) — Home Screen title “Fortis Admin”
- Storefront has **no** web manifest and does **not** register a service worker
- Unsigned launch of `/admin/` → `/prijava?next=/admin/` (email or Google), then back to dashboard
- Cache policy: network-only for admin HTML / API / auth; static allowlist only; no offline mutations
- Cache names use prefix `fortis-admin-`; logout clears only those caches
- iOS can still “Add to Home Screen” any URL without a manifest; install from `/admin/` for the correct app

## Web Push dispatch timing

- **Test (“Pošlji testno obvestilo”)** — immediate send on `/api/admin/push/test` to the current device endpoint (not the outbox worker). UI reports provider acceptance only, not confirmed on-device display.
- **Sample order (“Pošlji test naročila”)** — `/api/admin/notifications/sample-order` sends a `[TEST]` merchant email (same template + `email_outbox`, `order_id` null, unique `merchant_order_paid_test:{requestId}` dedupe) and an immediate `[TEST]` push to the current device only. No order rows, inventory, Stripe, or customer mail. Channels run independently; UI separates email vs push and never claims inbox/device delivery from provider acceptance.
- **Paid-order pushes** — durable `push_outbox` insert in the Stripe webhook, then **Next.js `after()`** drains the outbox in the same invocation (platform-supported; not bare fire-and-forget). Deduped by `order_paid:{orderId}:{subscriptionId}`.
- **Cron** `/api/cron/commerce` — retry/recovery only. On Vercel Hobby the schedule is **once daily** (`0 4 * * *` UTC in `vercel.json`). Transient failures that miss `after()` may wait until that run.

## Outstanding before real sales

**Full Stripe Checkout verification** (signed webhooks, browser payment, account order visibility) remains outstanding and intentionally postponed. Admin inventory and fulfillment work without completing that path. Payment status in admin is display-only.
