-- Fase 2 de la auditoría del agente: que el producto avise solo.
--
-- Hasta acá toda la automatización de la plataforma era UN trabajo
-- programado que generaba UN tipo de alerta: deudas con proveedores.
-- O sea que el producto perseguía al usuario por lo que debía y
-- callaba sobre la plata que no había entrado — que para un negocio
-- chico es la que duele, porque es la que necesita para operar. Y la
-- portada prometía "enterate antes de quedarte sin stock" sin que
-- existiera ninguna alerta de stock.
--
-- Se agregan los dos generadores que faltaban. Usan `type` distintos
-- ('clientes' e 'inventario', ya permitidos por el CHECK de la tabla)
-- a propósito: generate_financial_alerts() borra por
-- `type = 'financiera'`, así que compartir tipo haría que un generador
-- borrara las alertas del otro en cada corrida.

-- ── Umbral de stock por producto ─────────────────────────────────
-- Nullable a propósito: sin un número cargado no hay forma de saber
-- qué es "poco" para ese producto, y adivinar un umbral genérico
-- generaría ruido. Null = este producto no alerta.
alter table public.products
  add column if not exists min_stock numeric;

comment on column public.products.min_stock is
  'Cantidad mínima antes de avisar. Null = sin alerta de stock para este producto.';

-- ── Cuentas por cobrar vencidas ──────────────────────────────────
create or replace function private.generate_receivable_alerts()
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- Se limpian primero las que ya no corresponden (se cobró, se borró
  -- el movimiento, o todavía no cumple los 15 días). Acotado por
  -- related_entity_type además del tipo, para no pisar otras alertas
  -- de 'clientes' que se agreguen más adelante.
  delete from public.alerts a
  where a.type = 'clientes'
    and a.related_entity_type = 'transaction'
    and not exists (
      select 1
      from public.transactions t
      left join (
        select transaction_id, sum(amount) as paid
        from public.payments group by transaction_id
      ) p on p.transaction_id = t.id
      where t.id = a.related_entity_id
        and t.type = 'income'
        and (t.total - coalesce(p.paid, 0)) > 0.01
        and (current_date - t.transaction_date) >= 15
    );

  insert into public.alerts (organization_id, type, priority, message, related_entity_type, related_entity_id)
  select
    t.organization_id,
    'clientes',
    case
      when (current_date - t.transaction_date) >= 90 then 'critical'
      when (current_date - t.transaction_date) >= 60 then 'high'
      when (current_date - t.transaction_date) >= 30 then 'medium'
      else 'low'
    end,
    coalesce(c.name, 'Un cliente') || ' te debe S/ ' ||
      to_char(t.total - coalesce(p.paid, 0), 'FM999,999,990.00') ||
      ' desde hace ' || (current_date - t.transaction_date) || ' días.',
    'transaction',
    t.id
  from public.transactions t
  left join (
    select transaction_id, sum(amount) as paid
    from public.payments group by transaction_id
  ) p on p.transaction_id = t.id
  left join public.customers c on c.id = t.customer_id
  where t.type = 'income'
    and (t.total - coalesce(p.paid, 0)) > 0.01
    and (current_date - t.transaction_date) >= 15
  on conflict (organization_id, type, related_entity_id) do update set
    message = excluded.message,
    priority = excluded.priority,
    -- Si la prioridad subió, se vuelve a mostrar aunque la hayan
    -- descartado: es información nueva, no la misma repetida.
    dismissed_at = case
      when excluded.priority is distinct from public.alerts.priority then null
      else public.alerts.dismissed_at
    end,
    updated_at = now();
end;
$$;

-- ── Stock por debajo del mínimo ──────────────────────────────────
create or replace function private.generate_stock_alerts()
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  delete from public.alerts a
  where a.type = 'inventario'
    and a.related_entity_type = 'product'
    and not exists (
      select 1
      from public.inventory i
      join public.products pr on pr.id = i.product_id
      where pr.id = a.related_entity_id
        and pr.min_stock is not null
        and i.quantity <= pr.min_stock
    );

  insert into public.alerts (organization_id, type, priority, message, related_entity_type, related_entity_id)
  select
    i.organization_id,
    'inventario',
    case
      when i.quantity <= 0 then 'critical'
      when i.quantity <= pr.min_stock / 2 then 'high'
      else 'medium'
    end,
    case
      when i.quantity <= 0
        then 'Te quedaste sin ' || pr.name || '.'
      else 'Quedan ' || to_char(i.quantity, 'FM999,999,990.##') || ' de ' || pr.name ||
           ' (avisás por debajo de ' || to_char(pr.min_stock, 'FM999,999,990.##') || ').'
    end,
    'product',
    pr.id
  from public.inventory i
  join public.products pr on pr.id = i.product_id
  where pr.min_stock is not null
    and i.quantity <= pr.min_stock
  on conflict (organization_id, type, related_entity_id) do update set
    message = excluded.message,
    priority = excluded.priority,
    dismissed_at = case
      when excluded.priority is distinct from public.alerts.priority then null
      else public.alerts.dismissed_at
    end,
    updated_at = now();
end;
$$;

-- ── Un solo punto de entrada para el cron ────────────────────────
-- Así agregar un generador nuevo no obliga a tocar la programación.
create or replace function private.generate_all_alerts()
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform private.generate_financial_alerts();
  perform private.generate_receivable_alerts();
  perform private.generate_stock_alerts();
end;
$$;

-- El trabajo existente pasa a llamar al envoltorio, y se corre a las
-- 12:00 UTC en vez de las 8:00 — que en Perú (UTC-5) eran las 3 de la
-- mañana. Ahora quedan generadas a las 7, a tiempo para que sirvan
-- cuando alguien abre el negocio.
do $$
declare
  jid bigint;
begin
  select jobid into jid from cron.job where jobname = 'generate-financial-alerts-daily';
  if jid is not null then
    perform cron.alter_job(
      job_id := jid,
      schedule := '0 12 * * *',
      command := 'select private.generate_all_alerts()'
    );
  else
    perform cron.schedule(
      'generate-financial-alerts-daily',
      '0 12 * * *',
      'select private.generate_all_alerts()'
    );
  end if;
end $$;
