-- Comprobantes de pago: series, correlativos y emisión.
--
-- Lo que había antes eran tres columnas sueltas en transactions
-- (document_type, document_series, document_number) que el RPC
-- aceptaba pero nadie llenaba nunca. Se podía marcar "boleta" en una
-- venta y quedaba una boleta sin número, que no es una boleta.
--
-- ══ Las cuatro decisiones ════════════════════════════════════════
--
-- 1. La serie es una fila, no un texto. Cada sede puede tener la
--    suya (dos cajas emitiendo con la misma serie chocan) y el
--    correlativo tiene que avanzar de a uno sin saltos ni repetidos,
--    que es una garantía que sólo da la base.
--
-- 2. El comprador se congela dentro del comprobante. Se copian tipo,
--    número y nombre en el momento de emitir. Si mañana alguien
--    corrige el nombre del cliente, la boleta vieja no puede cambiar
--    — es un documento tributario, no una vista.
--
-- 3. El envío a SUNAT es un ciclo aparte de la venta. La venta ya
--    ocurrió y la plata entró; que el proveedor de emisión esté caído
--    no puede impedir cobrar. Por eso el estado vive en sus propias
--    columnas y admite reintento.
--
-- 4. Los códigos son los del catálogo de SUNAT (01 factura, 03
--    boleta; 1 DNI, 6 RUC). No se traducen en la aplicación: se
--    guardan como los espera el proveedor.

-- ── Identificación del cliente ──────────────────────────────────
-- `tax_id` existía pero sin tipo: no se podía distinguir un DNI de un
-- RUC, que es justo lo que decide si corresponde boleta o factura.
alter table public.customers
  add column if not exists doc_type text
    check (doc_type is null or doc_type in ('dni', 'ruc', 'ce', 'pasaporte', 'sin_documento')),
  add column if not exists doc_number text;

-- Se rellena lo que ya había: once dígitos es RUC, ocho es DNI, el
-- resto queda sin clasificar para que alguien lo mire.
update public.customers
set doc_number = coalesce(doc_number, nullif(btrim(tax_id), '')),
    doc_type = coalesce(
      doc_type,
      case
        when btrim(coalesce(tax_id, '')) ~ '^\d{11}$' then 'ruc'
        when btrim(coalesce(tax_id, '')) ~ '^\d{8}$' then 'dni'
        else null
      end
    )
where tax_id is not null and btrim(tax_id) <> '';

create index if not exists customers_doc
  on public.customers (organization_id, doc_number)
  where doc_number is not null;

-- ── Series ──────────────────────────────────────────────────────
create table if not exists public.document_series (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,

  document_type text not null
    check (document_type in ('boleta', 'factura', 'nota_venta', 'ticket')),
  -- B001, F001, NV001. El prefijo lo exige SUNAT según el tipo; se
  -- valida en la aplicación (lib/facturacion/documento.ts) porque el
  -- mensaje de error tiene que ser legible.
  serie text not null,

  -- Último correlativo entregado. El próximo es este + 1. Arranca en
  -- cero para que el primer comprobante sea el 1.
  correlativo integer not null default 0 check (correlativo >= 0),

  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,

  -- Dos series iguales en el mismo negocio harían dos comprobantes
  -- con el mismo número.
  constraint document_series_unica unique (organization_id, serie)
);

create index if not exists document_series_busqueda
  on public.document_series (organization_id, document_type, activa);

-- ── El comprobante dentro de la venta ───────────────────────────
alter table public.transactions
  -- Copia congelada del comprador (decisión 2).
  add column if not exists customer_doc_type text
    check (customer_doc_type is null or customer_doc_type in ('dni', 'ruc', 'ce', 'pasaporte', 'sin_documento')),
  add column if not exists customer_doc_number text,
  add column if not exists customer_name text,
  add column if not exists customer_address text,

  -- Ciclo de emisión (decisión 3).
  --   pendiente  → todavía no se mandó
  --   enviando   → se mandó y no volvió respuesta
  --   aceptado   → SUNAT lo aceptó
  --   rechazado  → SUNAT lo rechazó; hay que corregir y reemitir
  --   anulado    → se dio de baja
  --   no_aplica  → nota de venta o ticket: no va a SUNAT
  add column if not exists emision_estado text not null default 'no_aplica'
    check (emision_estado in ('no_aplica', 'pendiente', 'enviando', 'aceptado', 'rechazado', 'anulado')),
  add column if not exists emision_proveedor text,
  add column if not exists emision_at timestamptz,
  add column if not exists emision_error text,
  -- Lo que devolvió el proveedor, tal cual. Se guarda entero porque
  -- cuando SUNAT rechaza algo, el motivo está en un campo que no
  -- siempre es el mismo.
  add column if not exists emision_respuesta jsonb,
  add column if not exists cpe_hash text,
  add column if not exists cpe_pdf_url text,
  add column if not exists cpe_xml_url text,
  add column if not exists cpe_cdr_url text;

create index if not exists transactions_emision
  on public.transactions (organization_id, emision_estado)
  where emision_estado not in ('no_aplica', 'aceptado');


-- ══ Numeración atómica ══════════════════════════════════════════
--
-- Entrega el próximo correlativo de una serie. El UPDATE ... RETURNING
-- toma el lock de la fila, así que dos cajas emitiendo al mismo tiempo
-- reciben números distintos. Hacerlo con un SELECT y después un UPDATE
-- desde la aplicación es exactamente cómo se generan dos comprobantes
-- con el mismo número.
create or replace function public.siguiente_correlativo(
  org_id uuid,
  p_serie_id uuid
)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  nuevo integer;
begin
  if not private.is_org_member(org_id) then
    raise exception 'no pertenece a esta organización';
  end if;

  update public.document_series
  set correlativo = correlativo + 1,
      updated_at = now()
  where id = p_serie_id
    and organization_id = org_id
    and activa
  returning correlativo into nuevo;

  if nuevo is null then
    raise exception 'la serie no existe, no es de esta organización o está desactivada';
  end if;

  return nuevo;
end;
$$;

revoke all on function public.siguiente_correlativo(uuid, uuid) from public;
grant execute on function public.siguiente_correlativo(uuid, uuid) to authenticated;


-- ══ RLS ═════════════════════════════════════════════════════════
alter table public.document_series enable row level security;

create policy "org members read series" on public.document_series
  for select using (private.is_org_member(organization_id));
create policy "org members insert series" on public.document_series
  for insert with check (private.is_org_member(organization_id));
create policy "org members update series" on public.document_series
  for update using (private.is_org_member(organization_id));
create policy "org members delete series" on public.document_series
  for delete using (private.is_org_member(organization_id));

create trigger document_series_insert before insert on public.document_series
  for each row execute function private.handle_business_insert();
create trigger document_series_update before update on public.document_series
  for each row execute function private.handle_business_update();


-- ══ Datos del emisor ════════════════════════════════════════════
--
-- Un comprobante lleva impresos el RUC, la razón social y el domicilio
-- fiscal de quien emite. Van en la organización porque son de ella, no
-- de quien la usa.
alter table public.organizations
  add column if not exists ruc text,
  add column if not exists razon_social text,
  add column if not exists nombre_comercial text,
  add column if not exists domicilio_fiscal text,
  -- Credenciales del emisor electrónico. El token NO va acá: vive en
  -- las variables de entorno del despliegue. Esto es sólo qué
  -- proveedor usa esta organización y con qué RUC está dado de alta.
  add column if not exists emisor_proveedor text
    check (emisor_proveedor is null or emisor_proveedor in ('nubefact', 'ninguno'));

-- Nota sobre el envío: no hay tabla de cola ni cron.
-- Un comprobante que quedó "pendiente" se reintenta desde su pantalla.
-- Automatizarlo tiene sentido recién cuando haya volumen; por ahora un
-- reintento automático escondido sería peor, porque nadie se enteraría
-- de que SUNAT viene rechazando todo.
