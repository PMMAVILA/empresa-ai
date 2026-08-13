-- Paso 14: OCR/visión (secciones 14 y 16 de la especificación).

-- Campos de extracción estructurada que la sección 16 define para
-- `documents` y que hasta ahora no existían (solo había
-- file_path/file_hash/document_type/notes). `provider` acá es el
-- proveedor/emisor que figura EN la factura (ej. "Agroiquitos
-- V R E.I.R.L."), no el proveedor de IA que hizo la extracción — ese
-- dato vive aparte, en `pending_document_extractions.ai_provider`.
alter table public.documents
  add column provider text,
  add column document_number text,
  add column issue_date date,
  add column due_date date,
  add column currency text,
  add column total numeric,
  add column extracted_data jsonb,
  add column confidence_score numeric;

-- Extracción pendiente de confirmación del usuario. La sección 14
-- exige "User Confirmation" antes de "Database" en el pipeline — el
-- resultado de la IA nunca se escribe directo a `documents`, se
-- guarda acá primero (mismo criterio que `pending_email_previews` en
-- Sub-pasada 5: nada que la IA proponga se confirma solo). Una fila
-- por documento — extraer de nuevo pisa la anterior (upsert).
create table public.pending_document_extractions (
  document_id uuid primary key references public.documents(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  extracted jsonb not null,
  ai_provider text not null,
  confidence_score numeric,
  created_at timestamptz not null default now()
);

alter table public.pending_document_extractions enable row level security;

-- Cualquier miembro de la organización puede disparar y confirmar una
-- extracción (mismo nivel que subir/editar un documento — el patrón
-- estándar de "org members can insert/update" del Paso 5, no
-- restringido a admin como el borrado).
create policy "org members can read pending extractions"
  on public.pending_document_extractions for select
  using (private.is_org_member(organization_id));
create policy "org members can insert pending extractions"
  on public.pending_document_extractions for insert
  with check (private.is_org_member(organization_id));
create policy "org members can update pending extractions"
  on public.pending_document_extractions for update
  using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org members can delete pending extractions"
  on public.pending_document_extractions for delete
  using (private.is_org_member(organization_id));
