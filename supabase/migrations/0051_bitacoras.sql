-- Bitácoras: datos que define el cliente, no nosotros.
--
-- El caso que lo motiva es una avícola que quiere seguir la mortalidad
-- de sus pollos —muertes por día, tasa sobre el lote ingresado— pero
-- el punto es que sirva para lo que se le ocurra a cualquiera: la
-- temperatura de una cámara, los kilos de masa de una panadería, las
-- horas de una máquina.
--
-- ══ Por qué JSONB y no una tabla por bitácora ═══════════════════
--
-- La alternativa obvia es que la aplicación corra DDL y cree una tabla
-- de verdad por cada bitácora. Se descarta: cada tabla nueva necesita
-- sus cuatro policies de RLS, y un error ahí no da un dato mal sino
-- datos de otra organización. Además el esquema quedaría a merced de
-- lo que escriba un modelo de lenguaje.
--
-- Acá los valores van en una columna jsonb sobre una tabla fija, con
-- las mismas RLS que el resto del proyecto. Es más lento que columnas
-- nativas —a escala PyME, irrelevante; con millones de filas habría
-- que promover los campos calientes a columnas— y esa es una deuda
-- conocida, no una sorpresa.
--
-- ══ Por qué los campos tienen rol ═══════════════════════════════
--
-- Un constructor de formularios genérico produce tablas que nadie
-- puede graficar: el sistema no sabe si "12" hay que sumarlo,
-- promediarlo o restarlo de algo. El rol es lo que permite que la tasa
-- de mortalidad se calcule sola, sin que el cliente escriba una
-- fórmula (y sin que nosotros evaluemos expresiones que escribió otro,
-- que es una puerta abierta).

create table if not exists public.bitacoras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  -- Identificador estable para URLs y para que el agente la nombre.
  slug text not null,
  description text,

  -- Con qué frecuencia se espera un registro. Sirve para avisar que
  -- falta cargar, no para impedir cargar dos veces el mismo día.
  frecuencia text not null default 'diaria'
    check (frecuencia in ('diaria', 'semanal', 'mensual', 'eventual')),

  -- Cómo se llama lo que se sigue: "Galpón", "Lote", "Máquina". Va
  -- acá y no hardcodeado porque en pantalla se lee "Nuevo galpón", no
  -- "Nuevo sujeto".
  sujeto_label text not null default 'Sujeto',
  -- Si es false, la bitácora no tiene sujetos y los registros cuelgan
  -- directo de la organización (ej. "temperatura del depósito").
  usa_sujetos boolean not null default true,

  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,

  constraint bitacoras_slug_unico unique (organization_id, slug)
);

-- ── Campos ──────────────────────────────────────────────────────
--
-- `clave` es inmutable una vez que hay datos: es la llave dentro del
-- jsonb de cada registro. Cambiar la etiqueta visible es gratis;
-- cambiar la clave rompería el historial, así que no se ofrece.
-- Borrar tampoco borra: se desactiva, y los registros viejos siguen
-- teniendo el dato.
create table if not exists public.bitacora_campos (
  id uuid primary key default gen_random_uuid(),
  bitacora_id uuid not null references public.bitacoras(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z][a-z0-9_]{0,40}$'),
  label text not null,

  tipo text not null default 'numero'
    check (tipo in ('numero', 'entero', 'texto', 'opcion', 'booleano', 'fecha')),

  -- El rol es lo que el sistema entiende. Ver el comentario de arriba.
  --   merma   → se acumula y se descuenta de la población del sujeto
  --             (muertes, unidades rotas, descarte)
  --   conteo  → se acumula (huevos recogidos, piezas producidas)
  --   medida  → se promedia (peso, temperatura, humedad)
  --   costo   → dinero gastado en ese registro
  --   nota    → texto libre, no entra en ninguna cuenta
  rol text not null default 'medida'
    check (rol in ('merma', 'conteo', 'medida', 'costo', 'nota')),

  unidad text,
  requerido boolean not null default false,
  -- Sólo para tipo 'opcion'.
  opciones text[],
  orden integer not null default 0,
  activo boolean not null default true,

  created_at timestamptz not null default now(),

  constraint bitacora_campos_clave_unica unique (bitacora_id, clave),
  -- Un campo de opción sin opciones es un desplegable vacío: no se
  -- puede cargar nada y el error aparece recién al usarlo.
  constraint opciones_coherentes check (
    tipo <> 'opcion' or (opciones is not null and array_length(opciones, 1) > 0)
  ),
  -- Los roles que hacen aritmética exigen un campo numérico. Sumar
  -- texto no falla en jsonb: devuelve null y el total queda en cero
  -- sin que nadie se entere.
  constraint rol_coherente check (
    rol = 'nota' or rol = 'medida' or tipo in ('numero', 'entero')
  )
);

-- ── Sujetos ─────────────────────────────────────────────────────
--
-- Lo que se sigue. `poblacion_inicial` es la pieza que hace que esto
-- no sea un formulario: sin ella se puede sumar muertes, pero no hay
-- tasa de mortalidad contra nada.
create table if not exists public.bitacora_sujetos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  bitacora_id uuid not null references public.bitacoras(id) on delete cascade,
  nombre text not null,

  poblacion_inicial numeric check (poblacion_inicial is null or poblacion_inicial >= 0),
  unidad_poblacion text,

  inicio date,
  fin date,

  location_id uuid references public.locations(id) on delete set null,
  activo boolean not null default true,
  notas text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,

  constraint sujeto_periodo_coherente check (fin is null or inicio is null or fin >= inicio)
);

-- ── Registros ───────────────────────────────────────────────────
create table if not exists public.bitacora_registros (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  bitacora_id uuid not null references public.bitacoras(id) on delete cascade,
  sujeto_id uuid references public.bitacora_sujetos(id) on delete cascade,

  fecha date not null default current_date,
  datos jsonb not null default '{}'::jsonb,
  nota text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);

create index if not exists bitacora_registros_serie
  on public.bitacora_registros (bitacora_id, sujeto_id, fecha);
create index if not exists bitacora_registros_org
  on public.bitacora_registros (organization_id, fecha desc);
-- Para poder filtrar por valores adentro del jsonb sin escanear todo.
create index if not exists bitacora_registros_datos
  on public.bitacora_registros using gin (datos);

create index if not exists bitacora_sujetos_bitacora
  on public.bitacora_sujetos (bitacora_id, activo);
create index if not exists bitacora_campos_bitacora
  on public.bitacora_campos (bitacora_id, orden);


-- ══ RLS ═════════════════════════════════════════════════════════
alter table public.bitacoras enable row level security;
alter table public.bitacora_campos enable row level security;
alter table public.bitacora_sujetos enable row level security;
alter table public.bitacora_registros enable row level security;

create policy "org members read bitacoras" on public.bitacoras
  for select using (private.is_org_member(organization_id));
create policy "org members insert bitacoras" on public.bitacoras
  for insert with check (private.is_org_member(organization_id));
create policy "org members update bitacoras" on public.bitacoras
  for update using (private.is_org_member(organization_id));
create policy "org members delete bitacoras" on public.bitacoras
  for delete using (private.is_org_member(organization_id));

create policy "org members read sujetos" on public.bitacora_sujetos
  for select using (private.is_org_member(organization_id));
create policy "org members insert sujetos" on public.bitacora_sujetos
  for insert with check (private.is_org_member(organization_id));
create policy "org members update sujetos" on public.bitacora_sujetos
  for update using (private.is_org_member(organization_id));
create policy "org members delete sujetos" on public.bitacora_sujetos
  for delete using (private.is_org_member(organization_id));

create policy "org members read registros" on public.bitacora_registros
  for select using (private.is_org_member(organization_id));
create policy "org members insert registros" on public.bitacora_registros
  for insert with check (private.is_org_member(organization_id));
create policy "org members update registros" on public.bitacora_registros
  for update using (private.is_org_member(organization_id));
create policy "org members delete registros" on public.bitacora_registros
  for delete using (private.is_org_member(organization_id));

-- Los campos no llevan organization_id: se protegen por la bitácora de
-- la que cuelgan, para no tener dos fuentes de verdad sobre a qué
-- negocio pertenecen.
create policy "read campos" on public.bitacora_campos
  for select using (exists (
    select 1 from public.bitacoras b
    where b.id = bitacora_id and private.is_org_member(b.organization_id)));
create policy "write campos" on public.bitacora_campos
  for all using (exists (
    select 1 from public.bitacoras b
    where b.id = bitacora_id and private.is_org_member(b.organization_id)))
  with check (exists (
    select 1 from public.bitacoras b
    where b.id = bitacora_id and private.is_org_member(b.organization_id)));

create trigger bitacoras_insert before insert on public.bitacoras
  for each row execute function private.handle_business_insert();
create trigger bitacoras_update before update on public.bitacoras
  for each row execute function private.handle_business_update();

create trigger bitacora_sujetos_insert before insert on public.bitacora_sujetos
  for each row execute function private.handle_business_insert();
create trigger bitacora_sujetos_update before update on public.bitacora_sujetos
  for each row execute function private.handle_business_update();

create trigger bitacora_registros_insert before insert on public.bitacora_registros
  for each row execute function private.handle_business_insert();
create trigger bitacora_registros_update before update on public.bitacora_registros
  for each row execute function private.handle_business_update();


-- ══ Consultas ═══════════════════════════════════════════════════
--
-- Igual que las de 0048: SECURITY INVOKER, así las RLS se aplican
-- solas y una bitácora nunca muestra más de lo que la persona ya
-- podría consultar.

-- ── La serie diaria de un campo ─────────────────────────────────
-- Devuelve el valor del día y el acumulado corriente. El acumulado se
-- calcula en la base con una ventana y no sumando en JavaScript,
-- porque de eso salen la tasa y el saldo, y hacerlo en la aplicación
-- obliga a traerse la serie entera cada vez.
create or replace function public.bitacora_serie(
  p_bitacora_id uuid,
  p_campo text,
  p_desde date,
  p_hasta date,
  p_sujeto_id uuid default null
)
returns table (
  fecha date,
  valor numeric,
  acumulado numeric,
  registros bigint
)
language sql
stable
set search_path to ''
as $$
  with dias as (
    select d::date as fecha
    from generate_series(p_desde, p_hasta, interval '1 day') d
  ),
  agregado as (
    select
      r.fecha,
      -- `->>` y no `->`: el cast a numeric desde un jsonb de texto
      -- falla, desde el texto plano funciona. Un valor no numérico
      -- cargado a mano se ignora en vez de romper la consulta entera.
      sum(case when r.datos->>p_campo ~ '^-?[0-9]+(\.[0-9]+)?$'
               then (r.datos->>p_campo)::numeric end) as valor,
      count(*) as registros
    from public.bitacora_registros r
    where r.bitacora_id = p_bitacora_id
      and r.fecha between p_desde and p_hasta
      and (p_sujeto_id is null or r.sujeto_id = p_sujeto_id)
    group by r.fecha
  )
  select
    dias.fecha,
    coalesce(agregado.valor, 0),
    -- Los días sin registro no se saltean: mantienen el acumulado
    -- plano. Si faltaran, la curva uniría dos fechas lejanas con una
    -- recta y sugeriría un movimiento que no existió.
    sum(coalesce(agregado.valor, 0)) over (order by dias.fecha),
    coalesce(agregado.registros, 0)
  from dias
  left join agregado on agregado.fecha = dias.fecha
  order by dias.fecha;
$$;

-- ── Estado de cada sujeto ───────────────────────────────────────
-- Acá sale la tasa de mortalidad: merma acumulada contra la población
-- con la que arrancó el lote.
create or replace function public.bitacora_estado_sujetos(
  p_bitacora_id uuid,
  p_desde date default null,
  p_hasta date default null
)
returns table (
  sujeto_id uuid,
  sujeto text,
  poblacion_inicial numeric,
  unidad_poblacion text,
  merma_acumulada numeric,
  poblacion_actual numeric,
  tasa_merma numeric,
  registros bigint,
  primer_registro date,
  ultimo_registro date,
  dias_sin_cargar integer
)
language sql
stable
set search_path to ''
as $$
  with claves_merma as (
    select c.clave
    from public.bitacora_campos c
    where c.bitacora_id = p_bitacora_id and c.rol = 'merma'
  ),
  por_sujeto as (
    select
      r.sujeto_id,
      sum((
        select coalesce(sum(
          case when r.datos->>k.clave ~ '^-?[0-9]+(\.[0-9]+)?$'
               then (r.datos->>k.clave)::numeric else 0 end
        ), 0)
        from claves_merma k
      )) as merma,
      count(*) as registros,
      min(r.fecha) as primero,
      max(r.fecha) as ultimo
    from public.bitacora_registros r
    where r.bitacora_id = p_bitacora_id
      and (p_desde is null or r.fecha >= p_desde)
      and (p_hasta is null or r.fecha <= p_hasta)
    group by r.sujeto_id
  )
  select
    s.id,
    s.nombre,
    s.poblacion_inicial,
    s.unidad_poblacion,
    coalesce(p.merma, 0),
    case when s.poblacion_inicial is null then null
         else greatest(0, s.poblacion_inicial - coalesce(p.merma, 0)) end,
    -- Sin población inicial no hay tasa: devolver 0 sería afirmar que
    -- la mortalidad es nula, que es lo contrario de "no se sabe".
    case when s.poblacion_inicial is null or s.poblacion_inicial = 0 then null
         else round(coalesce(p.merma, 0) / s.poblacion_inicial * 100, 2) end,
    coalesce(p.registros, 0),
    p.primero,
    p.ultimo,
    case when p.ultimo is null then null
         else (current_date - p.ultimo)::integer end
  from public.bitacora_sujetos s
  left join por_sujeto p on p.sujeto_id = s.id
  where s.bitacora_id = p_bitacora_id
  order by s.activo desc, s.nombre;
$$;

-- ── Los registros en tabla ──────────────────────────────────────
-- Una fila por registro con el jsonb tal cual. Quien llama arma las
-- columnas con las definiciones de bitacora_campos — es lo que le
-- permite al catálogo de reportes generar la tabla y el Excel sin
-- saber de antemano qué campos tiene esta bitácora.
create or replace function public.bitacora_registros_tabla(
  p_bitacora_id uuid,
  p_desde date,
  p_hasta date,
  p_sujeto_id uuid default null
)
returns table (
  id uuid,
  fecha date,
  sujeto text,
  datos jsonb,
  nota text,
  cargado_por text,
  cargado_el timestamptz
)
language sql
stable
set search_path to ''
as $$
  select
    r.id,
    r.fecha,
    coalesce(s.nombre, '—'),
    r.datos,
    r.nota,
    coalesce(pr.full_name, pr.email, '—'),
    r.created_at
  from public.bitacora_registros r
  left join public.bitacora_sujetos s on s.id = r.sujeto_id
  left join public.profiles pr on pr.id = r.created_by
  where r.bitacora_id = p_bitacora_id
    and r.fecha between p_desde and p_hasta
    and (p_sujeto_id is null or r.sujeto_id = p_sujeto_id)
  order by r.fecha desc, r.created_at desc;
$$;
