-- El emisor electrónico es de cada empresa, no de la plataforma.
--
-- Corrige dos cosas de 0052.
--
-- ══ 1. La credencial no puede ser una columna de organizations ═══
--
-- En 0052 dejé `emisor_proveedor` en organizations y el token en una
-- variable de entorno del despliegue. Las dos cosas están mal:
--
--   · El token es por empresa. Cada negocio se da de alta en su PSE
--     con SU RUC y recibe SU credencial; una sola clave global emitiría
--     todos los comprobantes a nombre del mismo contribuyente.
--
--   · Una columna en organizations la lee cualquier miembro. La policy
--     de SELECT es `is_org_member`, así que el cajero, el contador y
--     el repositor podrían leer la clave con la que se emite ante
--     SUNAT haciendo un select desde el navegador.
--
-- Por eso va en su propia tabla, y esa tabla NO TIENE POLICY DE SELECT:
-- nadie la lee con la clave pública, ni siquiera el dueño. La lee el
-- servidor con service role en el momento de emitir, que es el único
-- lugar donde hace falta. Para la pantalla hay una función que dice
-- si está configurada y con qué proveedor, sin devolver el secreto.

create table if not exists public.organization_billing (
  organization_id uuid primary key references public.organizations(id) on delete cascade,

  proveedor text not null default 'nubefact'
    check (proveedor in ('nubefact')),
  -- La URL es parte de la credencial: Nubefact da una distinta por
  -- cuenta, y la de pruebas es otra.
  api_url text,
  api_token text,
  -- Modo de pruebas del proveedor. Se guarda para poder avisarlo en
  -- la pantalla: un comprobante emitido en pruebas no existe para
  -- SUNAT, y esa confusión cuesta cara.
  es_prueba boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.organization_billing enable row level security;

-- A propósito NO hay policy de select: con RLS activa y sin policy,
-- la tabla es ilegible para cualquiera que use la clave pública.
-- Tampoco hay insert/update/delete directos — todo pasa por la
-- función de abajo, que verifica el rol.


-- ══ 2. Guardar y consultar la credencial ════════════════════════

/**
 * Guarda las credenciales del emisor. Sólo dueño o admin: quien puede
 * emitir a nombre de la empresa ante SUNAT no es cualquier miembro.
 */
create or replace function public.guardar_credenciales_emisor(
  org_id uuid,
  p_api_url text,
  p_api_token text,
  p_es_prueba boolean default true
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  mi_rol text;
begin
  select role into mi_rol
  from public.organization_members
  where organization_id = org_id and user_id = auth.uid();

  if mi_rol is null or mi_rol not in ('owner', 'admin') then
    raise exception 'sólo el dueño o un admin pueden configurar el emisor electrónico';
  end if;

  insert into public.organization_billing (organization_id, api_url, api_token, es_prueba, updated_by)
  values (org_id, nullif(btrim(p_api_url), ''), nullif(btrim(p_api_token), ''), p_es_prueba, auth.uid())
  on conflict (organization_id) do update
  set api_url = excluded.api_url,
      -- Un token vacío no borra el guardado: la pantalla nunca lo
      -- muestra, así que si alguien edita la URL y deja el campo del
      -- token en blanco, lo esperable es que el token siga siendo el
      -- que estaba, no que se borre en silencio.
      api_token = coalesce(excluded.api_token, public.organization_billing.api_token),
      es_prueba = excluded.es_prueba,
      updated_at = now(),
      updated_by = auth.uid();
end;
$$;

revoke all on function public.guardar_credenciales_emisor(uuid, text, text, boolean) from public;
grant execute on function public.guardar_credenciales_emisor(uuid, text, text, boolean) to authenticated;

/**
 * Estado del emisor para la pantalla. Devuelve si está configurado,
 * nunca el token.
 */
create or replace function public.estado_emisor(org_id uuid)
returns table (configurado boolean, proveedor text, es_prueba boolean, actualizado timestamptz)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.is_org_member(org_id) then
    raise exception 'no pertenece a esta organización';
  end if;

  return query
  select
    (b.api_token is not null and b.api_url is not null),
    b.proveedor,
    b.es_prueba,
    b.updated_at
  from public.organization_billing b
  where b.organization_id = org_id;
end;
$$;

revoke all on function public.estado_emisor(uuid) from public;
grant execute on function public.estado_emisor(uuid) to authenticated;

-- `emisor_proveedor` en organizations queda sin uso: el proveedor vive
-- ahora en organization_billing. No se borra la columna para no romper
-- nada que la lea, pero no la escribe nadie más.
comment on column public.organizations.emisor_proveedor is
  'Obsoleta desde 0053 — el proveedor vive en organization_billing.';


-- ══ 3. Datos fiscales al crear la organización ══════════════════
--
-- Un comprobante lleva impresos el RUC, la razón social y el domicilio
-- fiscal de quien emite. Pedirlos al crear evita el estado incómodo de
-- un negocio que ya vende pero no puede emitir nada.

-- El RUC identifica al contribuyente: dos organizaciones con el mismo
-- RUC emitirían comprobantes que SUNAT ve como del mismo emisor, con
-- numeraciones que se pisan.
create unique index if not exists organizations_ruc_unico
  on public.organizations (ruc)
  where ruc is not null and deleted_at is null;

/**
 * Alta de organización, ahora con los datos fiscales.
 *
 * OJO con las sobrecargas: la versión de un solo argumento se ELIMINA
 * más abajo. Si quedaran las dos, una llamada con un solo parámetro
 * resolvería a la vieja por coincidencia exacta y los datos fiscales
 * se perderían sin error — es exactamente lo que pasó con
 * create_transaction (ver 0044c).
 */
create or replace function public.request_new_organization(
  org_name text,
  p_ruc text default null,
  p_razon_social text default null,
  p_domicilio_fiscal text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  new_org_id uuid;
  ruc_limpio text := nullif(btrim(coalesce(p_ruc, '')), '');
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  if ruc_limpio is not null and ruc_limpio !~ '^\d{11}$' then
    raise exception 'el RUC tiene que ser de once dígitos';
  end if;

  insert into public.organizations (name, ruc, razon_social, domicilio_fiscal, created_by)
  values (
    org_name,
    ruc_limpio,
    nullif(btrim(coalesce(p_razon_social, '')), ''),
    nullif(btrim(coalesce(p_domicilio_fiscal, '')), ''),
    auth.uid()
  )
  returning id into new_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_org_id, auth.uid(), 'owner')
  on conflict (organization_id, user_id) do nothing;

  insert into public.pending_owner_requests (organization_id, user_id)
  values (new_org_id, auth.uid());

  return new_org_id;
end;
$$;

-- La de un argumento se va: ver el comentario de arriba.
drop function if exists public.request_new_organization(text);

/**
 * Editar los datos fiscales después. Existe porque organizations no
 * tiene policy de UPDATE directa (a propósito, desde el Paso 23), así
 * que un .update() desde la aplicación queda bloqueado en silencio.
 */
create or replace function public.update_organization_fiscal(
  org_id uuid,
  p_ruc text default null,
  p_razon_social text default null,
  p_nombre_comercial text default null,
  p_domicilio_fiscal text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  mi_rol text;
  ruc_limpio text := nullif(btrim(coalesce(p_ruc, '')), '');
begin
  select role into mi_rol
  from public.organization_members
  where organization_id = org_id and user_id = auth.uid();

  if mi_rol is null or mi_rol not in ('owner', 'admin') then
    raise exception 'sólo el dueño o un admin pueden cambiar los datos fiscales';
  end if;

  if ruc_limpio is not null and ruc_limpio !~ '^\d{11}$' then
    raise exception 'el RUC tiene que ser de once dígitos';
  end if;

  update public.organizations
  set ruc = ruc_limpio,
      razon_social = nullif(btrim(coalesce(p_razon_social, '')), ''),
      nombre_comercial = nullif(btrim(coalesce(p_nombre_comercial, '')), ''),
      domicilio_fiscal = nullif(btrim(coalesce(p_domicilio_fiscal, '')), '')
  where id = org_id;
end;
$$;

revoke all on function public.update_organization_fiscal(uuid, text, text, text, text) from public;
grant execute on function public.update_organization_fiscal(uuid, text, text, text, text) to authenticated;
