-- RPC atómica: crea la transacción y sus líneas de detalle, calcula
-- el total server-side. No es SECURITY DEFINER: corre con los
-- privilegios del usuario que llama, así que la RLS de
-- transactions/transaction_items se sigue aplicando normalmente.
create function public.create_transaction(
  org_id uuid, p_type text, p_customer_id uuid, p_supplier_id uuid,
  p_transaction_date date, p_description text, p_items jsonb
) returns uuid
language plpgsql set search_path = '' as $$
declare
  new_tx_id uuid;
  computed_total numeric := 0;
  item jsonb;
begin
  insert into public.transactions
    (organization_id, type, customer_id, supplier_id, transaction_date, description, total)
  values (org_id, p_type, p_customer_id, p_supplier_id, p_transaction_date, p_description, 0)
  returning id into new_tx_id;

  for item in select * from jsonb_array_elements(p_items) loop
    insert into public.transaction_items
      (organization_id, transaction_id, product_id, description, quantity, unit_price, subtotal)
    values (
      org_id, new_tx_id, nullif(item->>'product_id','')::uuid, item->>'description',
      (item->>'quantity')::numeric, (item->>'unit_price')::numeric,
      (item->>'quantity')::numeric * (item->>'unit_price')::numeric
    );
    computed_total := computed_total + (item->>'quantity')::numeric * (item->>'unit_price')::numeric;
  end loop;

  update public.transactions set total = computed_total where id = new_tx_id;
  return new_tx_id;
end;
$$;

revoke execute on function public.create_transaction(uuid, text, uuid, uuid, date, text, jsonb) from public, anon;
grant execute on function public.create_transaction(uuid, text, uuid, uuid, date, text, jsonb) to authenticated;

-- Movimiento de inventario -> actualiza el stock agregado. Los
-- triggers de auditoría estándar de "inventory" (Paso 6) ya se
-- disparan solos sobre este insert/update, no hace falta duplicarlos.
create function private.apply_inventory_movement() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.inventory (organization_id, product_id, quantity)
  values (
    new.organization_id, new.product_id,
    case when new.movement_type = 'out' then -new.quantity else new.quantity end
  )
  on conflict (organization_id, product_id) do update set
    quantity = case new.movement_type
      when 'adjustment' then excluded.quantity
      else public.inventory.quantity + excluded.quantity
    end;
  return new;
end;
$$;

create trigger apply_inventory_movement after insert on public.inventory_movements
  for each row execute function private.apply_inventory_movement();
