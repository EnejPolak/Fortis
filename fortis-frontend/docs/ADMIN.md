# FORTIS Admin dashboard & PWA

## Access

- Server gate: `ADMIN_EMAILS` only (`src/lib/commerce/admin.ts`).
- `profiles.is_admin` cannot grant access outside the allowlist.
- Routes under `/admin/*` redirect unauthenticated users to `/prijava?next=/admin`.

## Sections

| Route | Purpose |
|-------|---------|
| `/admin` | Pregled — real counts from DB (0 / empty OK) |
| `/admin/narocila` | Orders + filters; detail with **read-only payment** |
| `/admin/zaloga` | Stock / SKU / price override + reservations display |
| `/admin/izdelki` | Catalogue variants + activate/deactivate |
| `/admin/nastavitve` | Fulfillment config + integration status |

## Admin-only PWA

- Manifest: `/admin/manifest.webmanifest` — `scope` and `start_url` are `/admin/`
- Service worker: `/admin/sw.js` registered with `{ scope: "/admin/" }`
- Public storefront keeps `src/app/manifest.ts` (start `/`)
- Install from an `/admin` page (HTTPS or localhost)

## Outstanding before real sales

**Full Stripe Checkout verification** (signed webhooks, browser payment, account order visibility) remains outstanding and intentionally postponed. Admin inventory and fulfillment work without completing that path. Payment status in admin is display-only.
