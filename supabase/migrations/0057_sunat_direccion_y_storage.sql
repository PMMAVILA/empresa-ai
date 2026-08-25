-- Facturación electrónica SUNAT directa (docs/plan-facturacion-sunat.md,
-- Día 3). Dos cosas que faltaban para poder armar un comprobante
-- completo: el desglose de dirección que Greenter exige (ubigeo,
-- departamento, provincia, distrito — `domicilio_fiscal` solo tiene
-- la línea de dirección) y dónde guardar el XML/CDR firmados.

alter table public.organizations
  add column if not exists ubigueo text,
  add column if not exists departamento text,
  add column if not exists provincia text,
  add column if not exists distrito text;
comment on column public.organizations.ubigueo is
  'Código de ubigeo INEI (6 dígitos, ej. 150101 = Lima/Lima/Lima). Requerido para emitir — lib/sunat/directo.ts rechaza sin esto.';

-- Bucket privado — mismo patrón que documents/photos
-- (0009_storage_documents_photos.sql). Sin policy de delete a
-- propósito: XML/CDR son comprobantes tributarios con retención legal
-- (5 años), nadie los borra vía API — solo con acceso directo a
-- Storage si hiciera falta un día.
insert into storage.buckets (id, name, public) values
  ('comprobantes', 'comprobantes', false)
on conflict (id) do nothing;

create policy "org members can read comprobantes"
  on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and private.is_org_member((storage.foldername(name))[1]::uuid));
create policy "org members can upload comprobantes"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and private.is_org_member((storage.foldername(name))[1]::uuid));
