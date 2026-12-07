# Owner privacy checklist (internal — not public)

Unresolved or confirm before treating privacy/cookie pages as final:

1. **Signed DPAs** with Supabase, Stripe, Resend, Vercel (and Meta if Pixel stays live).
2. **Exact retention periods** for orders / accounting records (accounting advice).
3. **Meta Pixel** — keep live advertising measurement or disable in production.
4. **Vercel Analytics** — confirm lawful-interest reliance for cookieless page metrics remains acceptable for the business.
5. **Staff/admin processing** (PWA push, admin accounts) — document only in internal/staff materials, not on public customer pages.
6. Apply any DB/privacy ops separately from public copy.
