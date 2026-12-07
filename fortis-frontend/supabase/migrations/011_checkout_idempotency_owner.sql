-- Bind checkout idempotency keys to a principal so another browser/user
-- cannot reuse a stolen key to attach their identity to a reserved order.
alter table public.checkout_idempotency_keys
  add column if not exists owner_principal text;

comment on column public.checkout_idempotency_keys.owner_principal is
  'sha256 hex of user:<uuid> or guest:<normalized-email>; set at key creation';

create index if not exists checkout_idempotency_keys_owner_idx
  on public.checkout_idempotency_keys (owner_principal);
