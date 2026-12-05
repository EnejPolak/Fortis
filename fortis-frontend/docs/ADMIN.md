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

- Name: **Fortis Admin** · short: **Fortis** · `id` / `start_url` / `scope`: `/admin/`
- Manifest: `/admin/manifest.webmanifest` (linked only from admin layout)
- Service worker: `/admin/sw.js` registered with `{ scope: "/admin/" }` only from admin layout
- Offline page: `/admin/offline.html` — no private data
- Icons: `/admin/icons/` (192, 512, maskable, Apple touch)
- Public storefront keeps `src/app/manifest.ts` (start `/`) and does **not** register this worker
- Cache policy: network-only for admin HTML / API / auth; static allowlist only; no offline mutations
- Cache names use prefix `fortis-admin-`; logout clears only those caches

## Outstanding before real sales

**Full Stripe Checkout verification** (signed webhooks, browser payment, account order visibility) remains outstanding and intentionally postponed. Admin inventory and fulfillment work without completing that path. Payment status in admin is display-only.
