-- Bloque A (continuación de 0044a): el cálculo de la venta.
--
-- Reemplaza el cuerpo de create_transaction, que sólo sumaba
-- cantidad × precio. El orden es el estándar del rubro: primero se
-- descuenta, después se calcula el impuesto sobre lo que queda.
--
-- Va en su propia migración porque 0044a es esquema y esto es lógica:
-- si alguna vez hay que corregir la aritmética, se toca sólo esto.

-- Reemplaza el cálculo de create_transaction, que sólo sumaba
-- cantidad × precio. El orden es el estándar del rubro: primero se
-- descuenta, después se calcula el impuesto sobre lo que queda.
create or replace function public.create_transaction(
  org_id uuid,
  p_type text,
  p_customer_id uuid,
  p_supplier_id uuid,
  p_transaction_date date,
  p_description text,
  p_items jsonb,
  p_location_id uuid default null,
  p_is_tax_inclusive boolean default true,
  p_payment_method text default null,
  p_sold_by uuid default null,
  p_document_type text default null,
  p_document_series text default null,
  p_document_number bigint default null
)
returns uuid
language plpgsql
set search_path to ''
as $$
declare
  new_tx_id uuid;
  new_item_id uuid;
  item jsonb;
  ajuste jsonb;
  bruto numeric;
  descuento numeric;
  neto numeric;
  base numeric;
  impuesto numeric;
  tasa numeric;
  acum_subtotal numeric := 0;
  acum_descuento numeric := 0;
  acum_impuesto numeric := 0;
begin
  insert into public.transactions
    (organization_id, type, customer_id, supplier_id, transaction_date, description,
     total, location_id, is_tax_inclusive, payment_method, sold_by,
     document_type, document_series, document_number)
  values (org_id, p_type, p_customer_id, p_supplier_id, p_transaction_date, p_description,
     0, p_location_id, p_is_tax_inclusive, p_payment_method, p_sold_by,
     p_document_type, p_document_series, p_document_number)
  returning id into new_tx_id;

  for item in select * from jsonb_array_elements(p_items) loop
    bruto := (item->>'quantity')::numeric * (item->>'unit_price')::numeric;
    descuento := coalesce((item->>'discount_amount')::numeric, 0);
    if descuento > bruto then
      raise exception 'el descuento (%) supera el importe de la línea (%)', descuento, bruto;
    end if;
    neto := bruto - descuento;
    tasa := coalesce((item->>'tax_rate')::numeric, 0);

    if p_is_tax_inclusive then
      -- El precio ya trae el impuesto: se desarma hacia atrás.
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
      org_id, new_tx_id, nullif(item->>'product_id','')::uuid, item->>'description',
      (item->>'quantity')::numeric, (item->>'unit_price')::numeric,
      round(base, 2), descuento,
      coalesce(item->>'tax_type', 'gravado'), tasa, round(impuesto, 2)
    )
    returning id into new_item_id;

    -- Los ajustes con su atribución: de qué campaña y con qué código.
    for ajuste in select * from jsonb_array_elements(coalesce(item->'adjustments', '[]'::jsonb)) loop
      insert into public.transaction_item_adjustments
        (organization_id, transaction_item_id, campaign_id, code_used, kind, amount)
      values (
        org_id, new_item_id,
        nullif(ajuste->>'campaign_id','')::uuid,
        nullif(ajuste->>'code_used',''),
        coalesce(ajuste->>'kind', 'manual'),
        (ajuste->>'amount')::numeric
      );
    end loop;

    acum_subtotal := acum_subtotal + round(base, 2);
    acum_descuento := acum_descuento + descuento;
    acum_impuesto := acum_impuesto + round(impuesto, 2);
  end loop;

  update public.transactions set
    subtotal = acum_subtotal,
    discount_total = acum_descuento,
    tax_total = acum_impuesto,
    total = acum_subtotal + acum_impuesto
  where id = new_tx_id;

  return new_tx_id;
end;
$$;
