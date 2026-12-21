-- Atomic, bounded rate-limit buckets for sensitive endpoints.
-- Public high-volume reads must not write here.
-- Apply before deploying the matching application code.

create table if not exists public.rate_limit_buckets (
  bucket_key text primary key
    check (char_length(bucket_key) between 8 and 80),
  hit_count integer not null check (hit_count >= 0),
  reset_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists rate_limit_buckets_reset_idx
  on public.rate_limit_buckets (reset_at);

alter table public.rate_limit_buckets enable row level security;

revoke all on table public.rate_limit_buckets from public, anon, authenticated;
grant all on table public.rate_limit_buckets to postgres, service_role;

create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_ms integer
)
returns table (ok boolean, retry_after_sec integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_reset timestamptz;
  v_window interval;
  v_rows integer;
  v_exists boolean;
begin
  if p_key is null or char_length(p_key) < 8 or char_length(p_key) > 80 then
    raise exception 'INVALID_RATE_LIMIT_KEY';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'INVALID_RATE_LIMIT';
  end if;
  if p_window_ms is null or p_window_ms < 1000 or p_window_ms > 86400000 then
    raise exception 'INVALID_RATE_LIMIT_WINDOW';
  end if;

  v_window := make_interval(secs => (p_window_ms::numeric / 1000.0));

  -- Drop finished windows first so growth stays bounded without resetting
  -- still-active counters.
  delete from public.rate_limit_buckets
  where reset_at <= now();

  select exists(
    select 1 from public.rate_limit_buckets where bucket_key = p_key
  ) into v_exists;

  if not v_exists then
    select count(*) into v_rows from public.rate_limit_buckets;
    if v_rows >= 20000 then
      ok := false;
      retry_after_sec := 60;
      return next;
      return;
    end if;
  end if;

  insert into public.rate_limit_buckets (bucket_key, hit_count, reset_at, updated_at)
  values (p_key, 1, now() + v_window, now())
  on conflict (bucket_key) do update
    set hit_count = case
          when public.rate_limit_buckets.reset_at <= now() then 1
          else public.rate_limit_buckets.hit_count + 1
        end,
        reset_at = case
          when public.rate_limit_buckets.reset_at <= now() then now() + v_window
          else public.rate_limit_buckets.reset_at
        end,
        updated_at = now()
  returning hit_count, reset_at into v_count, v_reset;

  ok := v_count <= p_limit;
  retry_after_sec := greatest(1, ceil(extract(epoch from (v_reset - now())))::integer);
  return next;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public;
revoke execute on function public.consume_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
