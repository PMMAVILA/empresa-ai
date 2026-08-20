-- Corregir un movimiento sin salir de la conversación (fase 4).
--
-- El catálogo del agente no tenía ninguna herramienta de modificación:
-- un error dictado era permanente por voz. Si decías «vendí dos a
-- noventa» y eran tres, había que entrar a la pantalla, encontrar el
-- movimiento y editarlo a mano — para un producto cuya premisa es
-- «hablale en vez de llenar formularios», el primer error te devolvía
-- al formulario.
--
-- Espeja a create_transaction: mismo cálculo de total (suma de
-- cantidad × precio unitario), en SQL y no en TypeScript, para no
-- tener dos versiones de la misma aritmética.
--
-- Invoker (no security definer), igual que create_transaction: la RLS
-- es la barrera real y así se respeta el rol de quien llama.
create or replace function public.update_transaction(
  org_id uuid,
  p_transaction_id uuid,
  p_transaction_date date default null,
  p_description text default null,
  p_customer_id uuid default null,
  p_supplier_id uuid default null,
  p_items jsonb default null
)
returns numeric
language plpgsql
set search_path to ''
as $$
declare
  total_actual numeric;
  total_nuevo numeric := 0;
  pagado numeric;
  item jsonb;
begin
  select t.total into total_actual
  from public.transactions t
  where t.id = p_transaction_id and t.organization_id = org_id;

  if total_actual is null then
    raise exception 'movimiento no encontrado en esta organización';
  end if;

  -- Null = no cambiar. Para cliente y proveedor eso significa que no
  -- se pueden vaciar desde acá; corregir a quién se le vendió es
  -- reasignarlo, no borrarlo.
  update public.transactions set
    transaction_date = coalesce(p_transaction_date, transaction_date),
    description      = coalesce(p_description, description),
    customer_id      = coalesce(p_customer_id, customer_id),
    supplier_id      = coalesce(p_supplier_id, supplier_id)
  where id = p_transaction_id;

  if p_items is null then
    return total_actual;
  end if;

  -- Las líneas se reemplazan enteras: corregir "eran tres y no dos" es
  -- volver a declarar el detalle, no parchear una fila suelta.
  delete from public.transaction_items where transaction_id = p_transaction_id;

  for item in select * from jsonb_array_elements(p_items) loop
    insert into public.transaction_items
      (organization_id, transaction_id, product_id, description, quantity, unit_price, subtotal)
    values (
      org_id, p_transaction_id, nullif(item->>'product_id','')::uuid, item->>'description',
      (item->>'quantity')::numeric, (item->>'unit_price')::numeric,
      (item->>'quantity')::numeric * (item->>'unit_price')::numeric
    );
    total_nuevo := total_nuevo + (item->>'quantity')::numeric * (item->>'unit_price')::numeric;
  end loop;

  -- Si ya se cobró más de lo que pasaría a valer, el movimiento
  -- quedaría con saldo negativo — que los widgets pintan como
  -- "saldado" y desajusta las cuentas por cobrar. Se corta antes.
  select coalesce(sum(amount), 0) into pagado
  from public.payments where transaction_id = p_transaction_id;

  if total_nuevo < pagado - 0.01 then
    raise exception 'el total nuevo (%) es menor a lo ya pagado (%)', total_nuevo, pagado;
  end if;

  update public.transactions set total = total_nuevo where id = p_transaction_id;
  return total_nuevo;
end;
$$;
