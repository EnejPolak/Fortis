-- Pooler-safe singleton lease so overlapping /api/cron/commerce runs cannot
-- release reservations or drain outboxes at the same time.

create table if not exists public.commerce_cron_lease (
  singleton boolean primary key default true check (singleton),
  locked_until timestamptz not null default to_timestamp(0),
  owner text
);

insert into public.commerce_cron_lease (singleton)
values (true)
on conflict (singleton) do nothing;

alter table public.commerce_cron_lease enable row level security;

revoke all on table public.commerce_cron_lease from public, anon, authenticated;
grant all on table public.commerce_cron_lease to postgres, service_role;

create or replace function public.try_acquire_commerce_cron_lease(
  p_owner text,
  p_ttl_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_owner is null or char_length(p_owner) < 8 or char_length(p_owner) > 80 then
    raise exception 'INVALID_CRON_LEASE_OWNER';
  end if;
  if p_ttl_seconds is null or p_ttl_seconds < 30 or p_ttl_seconds > 840 then
    raise exception 'INVALID_CRON_LEASE_TTL';
  end if;

  update public.commerce_cron_lease
  set locked_until = now() + make_interval(secs => p_ttl_seconds),
      owner = p_owner
  where singleton
    and locked_until <= now();

  return found;
end;
$$;

create or replace function public.release_commerce_cron_lease(p_owner text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.commerce_cron_lease
  set locked_until = now(),
      owner = null
  where singleton
    and owner = p_owner;
end;
$$;

revoke all on function public.try_acquire_commerce_cron_lease(text, integer) from public;
revoke execute on function public.try_acquire_commerce_cron_lease(text, integer)
  from public, anon, authenticated;
grant execute on function public.try_acquire_commerce_cron_lease(text, integer) to service_role;

revoke all on function public.release_commerce_cron_lease(text) from public;
revoke execute on function public.release_commerce_cron_lease(text)
  from public, anon, authenticated;
grant execute on function public.release_commerce_cron_lease(text) to service_role;
