-- Dos cosas que van juntas porque la segunda mide a la primera:
-- tareas con dueño y rastro, y los reportes exportables.
--
-- ══ Tareas ═══════════════════════════════════════════════════════
--
-- Una tarea sin dueño es un recordatorio. Para el caso que la motiva
-- —"preparar un pedido grande, ingresarlo a inventario y despacharlo
-- a la tienda"— hace falta saber a quién le toca, en qué anda y qué
-- pasó en el medio.
--
-- Las marcas de tiempo van como columnas y las pone un trigger, no la
-- aplicación: `complete_task` (la herramienta del agente) y el botón
-- de la pantalla actualizan `status` por caminos distintos, y si cada
-- uno tuviera que acordarse de sellar la fecha, el reporte de dilación
-- mediría según por dónde entró el cambio.

alter table public.tasks
  add column if not exists assigned_to uuid references auth.users(id) on delete set null,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz;

create index if not exists tasks_org_asignado
  on public.tasks (organization_id, assigned_to, status);

create or replace function private.sellar_avance_de_tarea()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.status is distinct from old.status then
    -- Se sella la primera vez y no se pisa después: si alguien
    -- reabre y vuelve a cerrar una tarea, "cuánto tardó en empezar"
    -- sigue siendo desde que empezó de verdad.
    if new.status = 'in_progress' and new.started_at is null then
      new.started_at := now();
    end if;

    if new.status = 'done' then
      if new.completed_at is null then new.completed_at := now(); end if;
      -- Una tarea que se cierra sin haber pasado por "en curso"
      -- igual empezó en algún momento; sin esto el tiempo de
      -- ejecución queda nulo y desaparece del promedio.
      if new.started_at is null then new.started_at := now(); end if;
    else
      new.completed_at := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_sellar_avance on public.tasks;
create trigger tasks_sellar_avance before update on public.tasks
  for each row execute function private.sellar_avance_de_tarea();

-- El seguimiento: qué se dijo y cuándo. Va como tabla aparte y no
-- como un campo de texto que se va pisando, porque la pregunta que
-- contesta es "qué pasó con esto", y eso es una secuencia.
create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  body text not null check (length(btrim(body)) > 0),
  -- Se guarda el estado en el que estaba la tarea al comentar: leído
  -- seis meses después, "no llegó el proveedor" sólo se entiende
  -- sabiendo en qué punto se dijo.
  status_at_time text,
  created_at timestamptz not null default now(),
  created_by uuid
);

create index if not exists task_comments_tarea
  on public.task_comments (task_id, created_at);

alter table public.task_comments enable row level security;

create policy "org members read task comments" on public.task_comments
  for select using (private.is_org_member(organization_id));
create policy "org members insert task comments" on public.task_comments
  for insert with check (private.is_org_member(organization_id));
create policy "org members update task comments" on public.task_comments
  for update using (private.is_org_member(organization_id));
create policy "org members delete task comments" on public.task_comments
  for delete using (private.is_org_member(organization_id));

-- El autor se sella con un default y no con handle_business_insert:
-- ese trigger escribe también `updated_by`, y esta tabla no tiene esa
-- columna —un comentario es un hecho fechado, no una fila que se
-- edite—, así que con el trigger puesto insertar cualquier comentario
-- revienta con 42703.
alter table public.task_comments
  alter column created_by set default auth.uid();


-- ══ Reportes exportables ═════════════════════════════════════════
--
-- Los de 0048 contestan "cómo viene": devuelven una fila por día o por
-- campaña y alimentan gráficos. Estos cuatro son lo contrario — la
-- fila cruda, para mirar en tabla y bajar a una planilla. Mismo
-- criterio de seguridad: SECURITY INVOKER, las RLS se aplican solas.

-- ── Detalle de ventas y compras, línea por línea ────────────────
-- Es el reporte "todo": cada línea de cada movimiento con quién la
-- registró, qué producto, qué campaña la descontó y con qué código.
-- Una fila por línea y no por movimiento, porque en una venta de tres
-- productos cada uno puede haber entrado con una promoción distinta.
create or replace function public.reporte_detalle(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null,
  p_tipo text default null
)
returns table (
  fecha date,
  tipo text,
  sede text,
  contraparte text,
  vendedor text,
  producto text,
  cantidad numeric,
  precio_unitario numeric,
  descuento numeric,
  campana text,
  codigo text,
  subtotal numeric,
  igv numeric,
  total_linea numeric,
  forma_de_pago text,
  comprobante text,
  movimiento_id uuid
)
language sql
stable
set search_path to ''
as $$
  select
    t.transaction_date,
    case when t.type = 'income' then 'Venta' else 'Compra' end,
    coalesce(l.name, 'Sin sede'),
    coalesce(c.name, s.name, '—'),
    coalesce(pr.full_name, pr.email, '—'),
    coalesce(p.name, i.description, 'Sin producto'),
    i.quantity,
    i.unit_price,
    coalesce(i.discount_amount, 0),
    coalesce(ca.name, case when coalesce(i.discount_amount, 0) > 0 then 'Descuento manual' else '—' end),
    coalesce(a.code_used, '—'),
    i.subtotal,
    i.tax_amount,
    i.subtotal + i.tax_amount,
    coalesce(t.payment_method, '—'),
    coalesce(t.document_type, '—'),
    t.id
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id
  left join public.locations l on l.id = t.location_id
  left join public.customers c on c.id = t.customer_id
  left join public.suppliers s on s.id = t.supplier_id
  left join public.profiles pr on pr.id = t.sold_by
  left join public.products p on p.id = i.product_id
  -- Un ajuste por línea como máximo: el motor no acumula campañas
  -- (ver lib/campaigns/engine.ts), así que no hay riesgo de duplicar
  -- la fila.
  left join public.transaction_item_adjustments a on a.transaction_item_id = i.id
  left join public.campaigns ca on ca.id = a.campaign_id
  where t.organization_id = org_id
    and t.transaction_date between p_desde and p_hasta
    and (p_location_id is null or t.location_id = p_location_id)
    and (p_tipo is null or t.type = p_tipo)
  order by t.transaction_date desc, t.id, i.id;
$$;

-- ── Inventario por producto ─────────────────────────────────────
-- El estado de hoy más el movimiento del último mes. "Veces que se
-- repuso" está separado de "cuánto entró" a propósito: un producto
-- que se repuso ocho veces en el mes se está comprando mal aunque el
-- total entrado sea el mismo que el de otro que entró una vez.
create or replace function public.reporte_inventario(
  org_id uuid,
  p_location_id uuid default null
)
returns table (
  producto text,
  sku text,
  sede text,
  stock numeric,
  minimo numeric,
  estado text,
  costo_unitario numeric,
  valor_a_costo numeric,
  entradas_mes numeric,
  reposiciones_mes bigint,
  salidas_mes numeric,
  ultimo_abastecedor text,
  ultima_entrada timestamptz
)
language sql
stable
set search_path to ''
as $$
  with mov as (
    select
      m.product_id,
      m.location_id,
      sum(m.quantity) filter (where m.movement_type = 'in') as entradas,
      count(*) filter (where m.movement_type = 'in') as reposiciones,
      sum(m.quantity) filter (where m.movement_type = 'out') as salidas
    from public.inventory_movements m
    where m.organization_id = org_id
      and m.created_at >= now() - interval '30 days'
    group by m.product_id, m.location_id
  ),
  ultima as (
    select distinct on (m.product_id, m.location_id)
      m.product_id, m.location_id, m.created_at, m.created_by
    from public.inventory_movements m
    where m.organization_id = org_id and m.movement_type = 'in'
    order by m.product_id, m.location_id, m.created_at desc
  )
  select
    p.name,
    coalesce(p.sku, '—'),
    coalesce(l.name, 'Sin sede'),
    coalesce(inv.quantity, 0),
    coalesce(p.min_stock, 0),
    case
      when coalesce(inv.quantity, 0) <= 0 then 'Sin stock'
      when p.min_stock is not null and inv.quantity <= p.min_stock then 'Bajo mínimo'
      when p.min_stock is not null and inv.quantity <= p.min_stock * 2 then 'Por reponer'
      else 'Normal'
    end,
    coalesce(p.cost, 0),
    round(coalesce(inv.quantity, 0) * coalesce(p.cost, 0), 2),
    coalesce(mov.entradas, 0),
    coalesce(mov.reposiciones, 0),
    coalesce(mov.salidas, 0),
    coalesce(pr.full_name, pr.email, '—'),
    ultima.created_at
  from public.products p
  left join public.inventory inv
    on inv.product_id = p.id
   and (p_location_id is null or inv.location_id = p_location_id)
  left join public.locations l on l.id = inv.location_id
  left join mov on mov.product_id = p.id and mov.location_id is not distinct from inv.location_id
  left join ultima on ultima.product_id = p.id and ultima.location_id is not distinct from inv.location_id
  left join public.profiles pr on pr.id = ultima.created_by
  where p.organization_id = org_id
  -- Lo que está en rojo primero: es un reporte que se abre para
  -- decidir qué comprar, no para leerlo alfabéticamente.
  order by
    case
      when coalesce(inv.quantity, 0) <= 0 then 0
      when p.min_stock is not null and inv.quantity <= p.min_stock then 1
      else 2
    end,
    p.name;
$$;

-- ── Rendimiento por producto ────────────────────────────────────
-- Extiende a reporte_por_producto (0048) con lo que hace falta para
-- decidir: en cuántas ventas distintas apareció y qué margen dejó.
-- El margen usa products.cost, que es el costo de hoy y no el del día
-- de la venta — sirve para ordenar productos entre sí, no para
-- cerrar la contabilidad.
create or replace function public.reporte_producto_rendimiento(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null
)
returns table (
  producto text,
  sku text,
  ventas bigint,
  unidades numeric,
  ingresos numeric,
  descuento numeric,
  costo_estimado numeric,
  margen_estimado numeric,
  margen_pct numeric,
  precio_promedio numeric
)
language sql
stable
set search_path to ''
as $$
  select
    coalesce(p.name, i.description, 'Sin producto'),
    coalesce(p.sku, '—'),
    count(distinct t.id),
    sum(i.quantity),
    round(sum(i.subtotal + i.tax_amount), 2),
    round(sum(coalesce(i.discount_amount, 0)), 2),
    round(sum(i.quantity * coalesce(p.cost, 0)), 2),
    round(sum(i.subtotal - i.quantity * coalesce(p.cost, 0)), 2),
    case when sum(i.subtotal) = 0 then 0
         else round(sum(i.subtotal - i.quantity * coalesce(p.cost, 0)) / sum(i.subtotal) * 100, 1)
    end,
    round(sum(i.subtotal + i.tax_amount) / nullif(sum(i.quantity), 0), 2)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id
  left join public.products p on p.id = i.product_id
  where t.organization_id = org_id
    and t.type = 'income'
    and t.transaction_date between p_desde and p_hasta
    and (p_location_id is null or t.location_id = p_location_id)
  group by coalesce(p.name, i.description, 'Sin producto'), p.sku
  order by 5 desc;
$$;

-- ── Dilación de tareas ──────────────────────────────────────────
-- Mide demora, no volumen. Las dos columnas que importan son cuánto
-- tarda alguien en *arrancar* algo que le asignaron y cuánto en
-- terminarlo: una persona que arranca al toque y tarda tres días
-- tiene un problema distinto al de una que arranca a los tres días y
-- termina en una hora.
--
-- Las tareas sin asignar se agrupan bajo "Sin asignar" en vez de
-- descartarse: si esa fila es la más grande, el problema no es de
-- nadie en particular.
create or replace function public.reporte_dilacion_tareas(
  org_id uuid,
  p_desde date,
  p_hasta date
)
returns table (
  responsable text,
  asignadas bigint,
  terminadas bigint,
  en_curso bigint,
  pendientes bigint,
  vencidas_abiertas bigint,
  dias_en_arrancar numeric,
  dias_en_terminar numeric,
  terminadas_a_tiempo bigint,
  terminadas_tarde bigint
)
language sql
stable
set search_path to ''
as $$
  select
    coalesce(pr.full_name, pr.email, 'Sin asignar'),
    count(*),
    count(*) filter (where t.status = 'done'),
    count(*) filter (where t.status = 'in_progress'),
    count(*) filter (where t.status = 'pending'),
    count(*) filter (where t.status <> 'done' and t.due_date is not null and t.due_date < current_date),
    round(avg(extract(epoch from (t.started_at - t.created_at)) / 86400)
          filter (where t.started_at is not null), 2),
    round(avg(extract(epoch from (t.completed_at - t.started_at)) / 86400)
          filter (where t.completed_at is not null and t.started_at is not null), 2),
    count(*) filter (where t.status = 'done' and (t.due_date is null or t.completed_at::date <= t.due_date)),
    count(*) filter (where t.status = 'done' and t.due_date is not null and t.completed_at::date > t.due_date)
  from public.tasks t
  left join public.profiles pr on pr.id = t.assigned_to
  where t.organization_id = org_id
    and t.created_at::date between p_desde and p_hasta
  group by coalesce(pr.full_name, pr.email, 'Sin asignar')
  order by 2 desc;
$$;
