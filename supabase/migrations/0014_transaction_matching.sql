-- Paso 15: Detección de duplicidad (sección 15 de la especificación).

-- Los movimientos cargados a mano nunca traen número de comprobante
-- hoy, pero los que se crean automáticamente desde un documento OCR
-- sí lo van a tener de acá en más. Sirve como señal adicional para
-- desambiguar dos compras al mismo proveedor por el mismo monto el
-- mismo día. Nullable, sin backfill.
alter table public.transactions add column document_number text;

-- Acelera el chequeo de archivo repetido, que corre en cada subida.
create index documents_org_file_hash_idx
  on public.documents (organization_id, file_hash)
  where file_hash is not null;

-- Acelera la búsqueda de candidatos a duplicado (proveedor + tipo +
-- fecha), que corre en cada confirmación de extracción.
create index transactions_dedup_idx
  on public.transactions (organization_id, supplier_id, type, transaction_date)
  where supplier_id is not null;
