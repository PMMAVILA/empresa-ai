-- update_transaction quedó desalineada con el bloque A.
--
-- La escribimos en 0042a cuando una línea era sólo cantidad × precio, y
-- recalcula el total sumando eso. Desde 0044b la venta también tiene
-- descuento e impuesto — así que corregir "eran tres y no dos" sobre
-- una venta con IGV le borraba el impuesto y los ajustes, y dejaba un
-- total que no coincidía con el de una venta creada igual.
--
-- Mismo cálculo que create_transaction, y de paso conserva la
-- atribución: los ajustes se vuelven a insertar con su campaña y su
-- código, para no perder de qué promoción salió el descuento al
-- corregir una cantidad.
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
  inclusivo boolean;
  new_item_id uuid;
  item jsonb;
  ajuste jsonb;
  bruto numeric; descuento numeric; neto numeric; base numeric;
  impuesto numeric; tasa numeric; pagado numeric;
  acum_subtotal numeric := 0; acum_descuento numeric := 0; acum_impuesto numeric := 0;
begin
  select t.total, t.is_tax_inclusive into total_actual, inclusivo
  from public.transactions t
  where t.id = p_transaction_id and t.organization_id = org_id;

  if total_actual is null then
    raise exception 'movimiento no encontrado en esta organización';
  end if;

  update public.transactions set
    transaction_date = coalesce(p_transaction_date, transaction_date),
    description      = coalesce(p_description, description),
    customer_id      = coalesce(p_customer_id, customer_id),
    supplier_id      = coalesce(p_supplier_id, supplier_id)
  where id = p_transaction_id;

  if p_items is null then
    return total_actual;
  end if;

  -- Los ajustes cuelgan de las líneas con on delete cascade, así que
  -- se van con ellas.
  delete from public.transaction_items where transaction_id = p_transaction_id;

  for item in select * from jsonb_array_elements(p_items) loop
    bruto := (item->>'quantity')::numeric * (item->>'unit_price')::numeric;
    descuento := coalesce((item->>'discount_amount')::numeric, 0);
    if descuento > bruto then
      raise exception 'el descuento (%) supera el importe de la línea (%)', descuento, bruto;
    end if;
    neto := bruto - descuento;
    tasa := coalesce((item->>'tax_rate')::numeric, 0);

    if inclusivo then
      base := neto / (1 + tasa);
      impuesto := neto - base;
    else
      base := neto;
      impuesto := neto * tasa;
    end if;

    insert into public.transaction_items
      (organization_id, transaction_id, product_id, description, quantity, unit_price,
       subtotal, discount_amount, tax_type, tax_rate, tax_amount)
    values (
      org_id, p_transaction_id, nullif(item->>'product_id','')::uuid, item->>'description',
      (item->>'quantity')::numeric, (item->>'unit_price')::numeric,
      round(base, 2), descuento,
      coalesce(item->>'tax_type', 'gravado'), tasa, round(impuesto, 2)
    )
    returning id into new_item_id;

    for ajuste in select * from jsonb_array_elements(coalesce(item->'adjustments', '[]'::jsonb)) loop
      insert into public.transaction_item_adjustments
        (organization_id, transaction_item_id, campaign_id, code_used, kind, amount)
      values (org_id, new_item_id, nullif(ajuste->>'campaign_id','')::uuid,
              nullif(ajuste->>'code_used',''), coalesce(ajuste->>'kind','manual'),
              (ajuste->>'amount')::numeric);
    end loop;

    acum_subtotal := acum_subtotal + round(base, 2);
    acum_descuento := acum_descuento + descuento;
    acum_impuesto := acum_impuesto + round(impuesto, 2);
  end loop;

  -- Si ya se cobró más de lo que pasaría a valer, el movimiento
  -- quedaría con saldo negativo — que los widgets pintan como
  -- "saldado" y desajusta las cuentas por cobrar.
  select coalesce(sum(amount), 0) into pagado
  from public.payments where transaction_id = p_transaction_id;

  if (acum_subtotal + acum_impuesto) < pagado - 0.01 then
    raise exception 'el total nuevo (%) es menor a lo ya pagado (%)',
      acum_subtotal + acum_impuesto, pagado;
  end if;

  update public.transactions set
    subtotal = acum_subtotal,
    discount_total = acum_descuento,
    tax_total = acum_impuesto,
    total = acum_subtotal + acum_impuesto
  where id = p_transaction_id;

  return acum_subtotal + acum_impuesto;
end;
$$;
