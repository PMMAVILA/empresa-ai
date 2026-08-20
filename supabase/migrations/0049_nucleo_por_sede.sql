-- Bloque E: el Núcleo mirado por sede — y el Núcleo dejando de
-- traerse la tabla entera.
--
-- El comentario del Núcleo decía "volumen chico, se trae todo y se
-- agrega acá en vez de sumar una RPC solo para esto". Era cierto con
-- siete movimientos; con un trimestre de ventas de dos sedes son más
-- de mil filas en cada carga de la pantalla de inicio, y crece para
-- siempre porque el filtro es la organización entera, sin fecha.
--
-- Estas dos funciones contestan lo mismo que el bucle de JavaScript
-- pero devuelven seis filas y una. Igual que las de 0048, van como
-- SECURITY INVOKER: las RLS se aplican tal cual.

-- Serie mensual para el gráfico de tendencia. Devuelve los últimos
-- p_meses meses completos incluyendo el actual, con ceros en los que
-- no hubo movimiento — si faltan, el gráfico une dos meses lejanos con
-- una recta y sugiere una caída que nunca pasó.
create or replace function public.reporte_por_mes(
  org_id uuid,
  p_meses integer default 6,
  p_location_id uuid default null
)
returns table (
  mes date,
  ingresos numeric,
  egresos numeric,
  utilidad numeric
)
language sql
stable
set search_path to ''
as $$
  select
    m::date,
    coalesce(sum(t.total) filter (where t.type = 'income'), 0),
    coalesce(sum(t.total) filter (where t.type = 'expense'), 0),
    coalesce(sum(t.total) filter (where t.type = 'income'), 0)
      - coalesce(sum(t.total) filter (where t.type = 'expense'), 0)
  from generate_series(
    date_trunc('month', current_date) - ((p_meses - 1) || ' months')::interval,
    date_trunc('month', current_date),
    interval '1 month'
  ) m
  left join public.transactions t
    on date_trunc('month', t.transaction_date) = m
   and t.organization_id = org_id
   and (p_location_id is null or t.location_id = p_location_id)
  group by m
  order by m;
$$;

-- Cuentas por cobrar y por pagar: saldo sin cubrir, o sea el total del
-- movimiento menos lo que ya se pagó. El saldo se calcula por
-- movimiento y recién después se suma — sumar totales y pagos por
-- separado da el mismo número sólo mientras nadie pague de más, y
-- taparía justamente el caso que hay que ver.
create or replace function public.reporte_cuentas(
  org_id uuid,
  p_location_id uuid default null
)
returns table (
  por_cobrar numeric,
  n_cobrar bigint,
  por_pagar numeric,
  n_pagar bigint
)
language sql
stable
set search_path to ''
as $$
  with saldos as (
    select
      t.type,
      t.total - coalesce((
        select sum(p.amount) from public.payments p where p.transaction_id = t.id
      ), 0) as saldo
    from public.transactions t
    where t.organization_id = org_id
      and (p_location_id is null or t.location_id = p_location_id)
  )
  select
    coalesce(sum(saldo) filter (where type = 'income' and saldo > 0.01), 0),
    count(*) filter (where type = 'income' and saldo > 0.01),
    coalesce(sum(saldo) filter (where type = 'expense' and saldo > 0.01), 0),
    count(*) filter (where type = 'expense' and saldo > 0.01)
  from saldos;
$$;

create index if not exists payments_tx on public.payments (transaction_id);
