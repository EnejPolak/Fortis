# Supabase Auth email templates

## Reset password (recovery)

1. Open **Supabase Dashboard → Authentication → Email Templates → Reset password**.
2. Keep your Fortis visual design if you already customized it.
3. Ensure the primary button/link uses **exactly**:

```html
<a href="{{ .ConfirmationURL }}">…</a>
```

Do **not** use `{{ .SiteURL }}` (or `{{ .SiteURL }}/…`) as the button href — that sends users to the homepage (and to whatever Site URL is configured, often `localhost` during early setup).

`{{ .ConfirmationURL }}` is the supported recovery link. With this app it resolves through `/auth/callback?next=/novo-geslo` when `redirectTo` is set correctly by the storefront.

Reference HTML (optional paste): `recovery.html`.
