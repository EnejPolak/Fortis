-- Make reserve_stock_for_order idempotent per order+variant.
-- Reopening / parallel tabs for the same checkout must not double-decrement
-- available stock or accumulate duplicate active reservations.

create or replace function public.reserve_stock_for_order(
  p_order_id uuid,
  p_items jsonb,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item record;
  available integer;
  already integer;
  needed integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ITEMS';
  end if;

  for item in
    select
      (e->>'variant_id')::text as variant_id,
      (e->>'quantity')::integer as quantity
    from jsonb_array_elements(p_items) e
    order by 1
  loop
    if item.variant_id is null or item.quantity is null or item.quantity <= 0 then
      raise exception 'INVALID_ITEM';
    end if;

    select stock_quantity into available
    from public.product_inventory
    where variant_id = item.variant_id
      and is_active = true
    for update;

    if not found then
      raise exception 'NO_INVENTORY:%', item.variant_id;
    end if;

    select coalesce(sum(quantity), 0)::integer into already
    from public.inventory_reservations
    where order_id = p_order_id
      and variant_id = item.variant_id
      and status = 'active';

    needed := item.quantity - already;

    if needed <= 0 then
      -- Already holding enough for this checkout; refresh TTL only.
      update public.inventory_reservations
      set expires_at = p_expires_at,
          updated_at = now()
      where order_id = p_order_id
        and variant_id = item.variant_id
        and status = 'active';
      continue;
    end if;

    if available < needed then
      raise exception 'INSUFFICIENT_STOCK:%:%:%', item.variant_id, available, needed;
    end if;

    update public.product_inventory
    set stock_quantity = stock_quantity - needed,
        updated_at = now()
    where variant_id = item.variant_id;

    if already > 0 then
      update public.inventory_reservations
      set quantity = quantity + needed,
          expires_at = p_expires_at,
          updated_at = now()
      where id = (
        select id
        from public.inventory_reservations
        where order_id = p_order_id
          and variant_id = item.variant_id
          and status = 'active'
        order by created_at asc
        limit 1
      );
    else
      insert into public.inventory_reservations (
        order_id, variant_id, quantity, status, expires_at
      ) values (
        p_order_id, item.variant_id, needed, 'active', p_expires_at
      );
    end if;

    insert into public.stock_movements (
      variant_id, delta, reason, order_id, note
    ) values (
      item.variant_id, -needed, 'reserve', p_order_id, 'checkout reservation'
    );
  end loop;

  update public.orders
  set reservation_expires_at = p_expires_at,
      updated_at = now()
  where id = p_order_id;
end;
$$;

revoke all on function public.reserve_stock_for_order(uuid, jsonb, timestamptz) from public;
revoke execute on function public.reserve_stock_for_order(uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_stock_for_order(uuid, jsonb, timestamptz) to service_role;
