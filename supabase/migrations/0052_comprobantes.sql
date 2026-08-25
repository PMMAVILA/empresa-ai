-- Sincroniza el repo con lo que ya está aplicado en producción
-- (migración remota "comprobantes", 20260824012916) — se hizo directo
-- contra la base sin pasar por un archivo local, así que quedó fuera
-- de git. Contenido exacto, sin cambios: base provider-agnóstica de
-- identidad del cliente, numeración de comprobantes y estado de envío.

alter table public.customers
  add column if not exists doc_type text
    check (doc_type is null or doc_type in ('dni', 'ruc', 'ce', 'pasaporte', 'sin_documento')),
  add column if not exists doc_number text;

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

create table if not exists public.document_series (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  document_type text not null
    check (document_type in ('boleta', 'factura', 'nota_venta', 'ticket')),
  serie text not null,
  correlativo integer not null default 0 check (correlativo >= 0),
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  constraint document_series_unica unique (organization_id, serie)
);

create index if not exists document_series_busqueda
  on public.document_series (organization_id, document_type, activa);

alter table public.transactions
  add column if not exists customer_doc_type text
    check (customer_doc_type is null or customer_doc_type in ('dni', 'ruc', 'ce', 'pasaporte', 'sin_documento')),
  add column if not exists customer_doc_number text,
  add column if not exists customer_name text,
  add column if not exists customer_address text,
  add column if not exists emision_estado text not null default 'no_aplica'
    check (emision_estado in ('no_aplica', 'pendiente', 'enviando', 'aceptado', 'rechazado', 'anulado')),
  add column if not exists emision_proveedor text,
  add column if not exists emision_at timestamptz,
  add column if not exists emision_error text,
  add column if not exists emision_respuesta jsonb,
  add column if not exists cpe_hash text,
  add column if not exists cpe_pdf_url text,
  add column if not exists cpe_xml_url text,
  add column if not exists cpe_cdr_url text;

create index if not exists transactions_emision
  on public.transactions (organization_id, emision_estado)
  where emision_estado not in ('no_aplica', 'aceptado');

create or replace function public.siguiente_correlativo(
  org_id uuid, p_serie_id uuid
)
returns integer
language plpgsql security definer set search_path to '' as $$
declare
  nuevo integer;
begin
  if not private.is_org_member(org_id) then
    raise exception 'no pertenece a esta organización';
  end if;

  update public.document_series
  set correlativo = correlativo + 1, updated_at = now()
  where id = p_serie_id and organization_id = org_id and activa
  returning correlativo into nuevo;

  if nuevo is null then
    raise exception 'la serie no existe, no es de esta organización o está desactivada';
  end if;

  return nuevo;
end;
$$;

revoke all on function public.siguiente_correlativo(uuid, uuid) from public;
grant execute on function public.siguiente_correlativo(uuid, uuid) to authenticated;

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

alter table public.organizations
  add column if not exists ruc text,
  add column if not exists razon_social text,
  add column if not exists nombre_comercial text,
  add column if not exists domicilio_fiscal text,
  add column if not exists emisor_proveedor text
    check (emisor_proveedor is null or emisor_proveedor in ('nubefact', 'ninguno'));
