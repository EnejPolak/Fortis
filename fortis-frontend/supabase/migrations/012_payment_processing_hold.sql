-- Hold inventory while Stripe async/delayed payment methods are in flight.
-- Without this, release_stale_reservations could restock before async_payment_succeeded.

alter table public.orders
  drop constraint if exists orders_payment_status_check;

alter table public.orders
  add constraint orders_payment_status_check
  check (payment_status in ('pending', 'processing', 'paid', 'failed', 'cancelled'));

comment on column public.orders.payment_status is
  'pending=checkout open; processing=async payment in flight (do not release stock); paid/failed/cancelled terminal.';

-- Stale release must not touch processing (or paid) orders.
create or replace function public.release_stale_reservations(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = public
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
      -- Async payment still open — keep reservation; caller may extend expires_at.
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

revoke all on function public.release_stale_reservations(integer) from public;
revoke execute on function public.release_stale_reservations(integer) from public, anon, authenticated;
grant execute on function public.release_stale_reservations(integer) to service_role;
