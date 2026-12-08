-- Stale-safe admin stock adjust + Slovenian default audit note.
-- Signature gains optional p_expected_quantity (null = no concurrency check).

drop function if exists public.admin_adjust_stock(text, integer, uuid, text);

create or replace function public.admin_adjust_stock(
  p_variant_id text,
  p_new_quantity integer,
  p_actor uuid,
  p_note text default null,
  p_expected_quantity integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_qty integer;
  delta integer;
  audit_note text;
begin
  if p_new_quantity < 0 then
    raise exception 'NEGATIVE_STOCK';
  end if;

  if not exists (
    select 1 from public.profiles where id = p_actor and is_admin = true
  ) then
    raise exception 'NOT_ADMIN';
  end if;

  select stock_quantity into current_qty
  from public.product_inventory
  where variant_id = p_variant_id
  for update;

  if not found then
    raise exception 'NO_INVENTORY';
  end if;

  if p_expected_quantity is not null and current_qty is distinct from p_expected_quantity then
    raise exception 'STALE_STOCK';
  end if;

  delta := p_new_quantity - current_qty;

  update public.product_inventory
  set stock_quantity = p_new_quantity,
      updated_at = now()
  where variant_id = p_variant_id;

  audit_note := coalesce(nullif(trim(p_note), ''), 'Ročna sprememba zaloge');
  -- Always record previous → new for the audit trail (delta is also stored).
  audit_note := audit_note || ' (' || current_qty::text || ' → ' || p_new_quantity::text || ')';

  insert into public.stock_movements (
    variant_id, delta, reason, actor_user_id, note
  ) values (
    p_variant_id, delta, 'admin_adjust', p_actor, audit_note
  );
end;
$$;

revoke all on function public.admin_adjust_stock(text, integer, uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.admin_adjust_stock(text, integer, uuid, text, integer)
  to service_role;

notify pgrst, 'reload schema';
