-- Bloque D: la capa de datos de los reportes.
--
-- Todo agregado en SQL y no en la app. La versión anterior
-- (lib/reports/metrics.ts) se traía las filas del período y sumaba en
-- JavaScript: con tres meses de ventas eso son miles de filas por
-- pantalla, y con un año deja de entrar en una request. Acá vuelve una
-- fila por día, por sede o por campaña.
--
-- Van como SECURITY INVOKER (el default, sin `security definer`): así
-- las RLS de transactions/transaction_items se aplican tal cual y un
-- reporte nunca puede mostrar más de lo que la persona ya podría ver
-- consultando las tablas.
--
-- p_location_id null = todas las sedes. Es el caso de la vista macro
-- de Núcleo; con sede elegida, la misma función responde el detalle.

-- ── Resumen del período ─────────────────────────────────────────
create or replace function public.reporte_resumen(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null
)
returns table (
  ingresos numeric,
  egresos numeric,
  utilidad numeric,
  descuentos numeric,
  impuestos numeric,
  movimientos bigint,
  ventas bigint,
  ticket_promedio numeric
)
language sql
stable
set search_path to ''
as $$
  select
    coalesce(sum(t.total) filter (where t.type = 'income'), 0),
    coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    coalesce(sum(t.total) filter (where t.type = 'income'), 0)
      - coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    coalesce(sum(t.discount_total) filter (where t.type = 'income'), 0),
    coalesce(sum(t.tax_total) filter (where t.type = 'income'), 0),
    count(*),
    count(*) filter (where t.type = 'income'),
    -- El ticket promedio se calcula sólo sobre ventas: mezclarle los
    -- gastos daría un número que no significa nada.
    case when count(*) filter (where t.type = 'income') = 0 then 0
         else round(coalesce(sum(t.total) filter (where t.type = 'income'), 0)
                    / count(*) filter (where t.type = 'income'), 2)
    end
  from public.transactions t
  where t.organization_id = org_id
    and t.transaction_date between p_desde and p_hasta
    and (p_location_id is null or t.location_id = p_location_id);
$$;

-- ── Por día ─────────────────────────────────────────────────────
-- Devuelve todos los días del rango, incluso los que no tuvieron
-- movimiento: un gráfico al que le faltan los días en cero miente
-- sobre la forma de la curva (une el viernes con el lunes como si
-- nada hubiera pasado el fin de semana).
create or replace function public.reporte_por_dia(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null
)
returns table (
  dia date,
  ingresos numeric,
  egresos numeric,
  utilidad numeric,
  ventas bigint
)
language sql
stable
set search_path to ''
as $$
  select
    d::date,
    coalesce(sum(t.total) filter (where t.type = 'income'), 0),
    coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    coalesce(sum(t.total) filter (where t.type = 'income'), 0)
      - coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    count(t.id) filter (where t.type = 'income')
  from generate_series(p_desde, p_hasta, interval '1 day') d
  left join public.transactions t
    on t.transaction_date = d::date
   and t.organization_id = org_id
   and (p_location_id is null or t.location_id = p_location_id)
  group by d
  order by d;
$$;

-- ── Por sede ────────────────────────────────────────────────────
-- Las ventas sin sede se agrupan aparte y no se descartan: en una
-- organización que empezó sin sedes son todas las viejas.
create or replace function public.reporte_por_sede(
  org_id uuid,
  p_desde date,
  p_hasta date
)
returns table (
  location_id uuid,
  sede text,
  ingresos numeric,
  egresos numeric,
  utilidad numeric,
  ventas bigint
)
language sql
stable
set search_path to ''
as $$
  select
    t.location_id,
    coalesce(l.name, 'Sin sede'),
    coalesce(sum(t.total) filter (where t.type = 'income'), 0),
    coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    coalesce(sum(t.total) filter (where t.type = 'income'), 0)
      - coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    count(*) filter (where t.type = 'income')
  from public.transactions t
  left join public.locations l on l.id = t.location_id
  where t.organization_id = org_id
    and t.transaction_date between p_desde and p_hasta
  group by t.location_id, l.name
  order by 5 desc;
$$;

-- ── Por campaña ─────────────────────────────────────────────────
-- Esto es lo que hace que una campaña sea "medible": qué se resignó
-- (descuento) contra qué se movió (las líneas que lo llevaron). El
-- ingreso atribuido es el neto de esas líneas, no el de la venta
-- entera — si alguien compró tres cosas y sólo una estaba en promo,
-- atribuirle toda la venta a la campaña la haría ver mejor de lo que
-- fue.
create or replace function public.reporte_por_campana(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null
)
returns table (
  campaign_id uuid,
  campana text,
  usos bigint,
  unidades numeric,
  descuento numeric,
  ingreso_atribuido numeric
)
language sql
stable
set search_path to ''
as $$
  select
    a.campaign_id,
    coalesce(c.name, 'Descuento manual'),
    count(distinct t.id),
    coalesce(sum(i.quantity), 0),
    coalesce(sum(a.amount), 0),
    coalesce(sum(i.subtotal + i.tax_amount), 0)
  from public.transaction_item_adjustments a
  join public.transaction_items i on i.id = a.transaction_item_id
  join public.transactions t on t.id = i.transaction_id
  left join public.campaigns c on c.id = a.campaign_id
  where t.organization_id = org_id
    and t.type = 'income'
    and t.transaction_date between p_desde and p_hasta
    and (p_location_id is null or t.location_id = p_location_id)
  group by a.campaign_id, c.name
  order by 5 desc;
$$;

-- ── Por producto ────────────────────────────────────────────────
create or replace function public.reporte_por_producto(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null,
  p_limite integer default 20
)
returns table (
  product_id uuid,
  producto text,
  unidades numeric,
  ingresos numeric,
  descuento numeric
)
language sql
stable
set search_path to ''
as $$
  select
    i.product_id,
    coalesce(p.name, i.description, 'Sin producto'),
    coalesce(sum(i.quantity), 0),
    coalesce(sum(i.subtotal + i.tax_amount), 0),
    coalesce(sum(i.discount_amount), 0)
  from public.transaction_items i
  join public.transactions t on t.id = i.transaction_id
  left join public.products p on p.id = i.product_id
  where t.organization_id = org_id
    and t.type = 'income'
    and t.transaction_date between p_desde and p_hasta
    and (p_location_id is null or t.location_id = p_location_id)
  group by i.product_id, coalesce(p.name, i.description, 'Sin producto')
  order by 4 desc
  limit p_limite;
$$;

-- ── Por vendedor ────────────────────────────────────────────────
create or replace function public.reporte_por_vendedor(
  org_id uuid,
  p_desde date,
  p_hasta date,
  p_location_id uuid default null
)
returns table (
  sold_by uuid,
  vendedor text,
  ventas bigint,
  ingresos numeric,
  ticket_promedio numeric
)
language sql
stable
set search_path to ''
as $$
  select
    t.sold_by,
    coalesce(pr.full_name, pr.email, 'Sin asignar'),
    count(*),
    coalesce(sum(t.total), 0),
    round(coalesce(sum(t.total), 0) / count(*), 2)
  from public.transactions t
  left join public.profiles pr on pr.id = t.sold_by
  where t.organization_id = org_id
    and t.type = 'income'
    and t.transaction_date between p_desde and p_hasta
    and (p_location_id is null or t.location_id = p_location_id)
  group by t.sold_by, pr.full_name, pr.email
  order by 4 desc;
$$;

-- Los reportes recorren transactions por fecha una y otra vez; sin
-- esto es un seq scan por cada gráfico de la pantalla.
create index if not exists transactions_org_fecha
  on public.transactions (organization_id, transaction_date desc);
create index if not exists transaction_items_tx
  on public.transaction_items (transaction_id);
create index if not exists tia_item
  on public.transaction_item_adjustments (transaction_item_id);
