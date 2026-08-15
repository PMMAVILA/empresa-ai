-- Paso 14 (OCR/visión): campos que se sumaron a la extracción después
-- de la migración 0012 — RUC del proveedor y hora de emisión (además
-- de la fecha).
alter table public.documents
  add column provider_tax_id text,
  add column issue_time text;
