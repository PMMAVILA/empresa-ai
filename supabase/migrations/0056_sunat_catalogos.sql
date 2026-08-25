-- Facturación electrónica SUNAT directa (docs/plan-facturacion-sunat.md,
-- Día 1). Campos de catálogo SUNAT que Greenter exige para armar un
-- XML UBL 2.1 válido y que el esquema todavía no tiene. La identidad
-- del cliente (Cat. 06) y el resultado del envío ya existen —
-- 0052_comprobantes.sql agregó customers.doc_type/doc_number y
-- transactions.emision_estado/cpe_* — se mapean en
-- lib/sunat/catalogos.ts en vez de duplicarlos acá.
--
-- Catálogos SUNAT referenciados (ver manual de negocios SUNAT):
--   Cat. 03 — unidades de medida (código UN/ECE rec 20)
--   Cat. 07 — tipo de afectación del IGV
--   Cat. 51 — tipo de operación

-- Cat. 03. Código libre hoy (units.abbreviation, ej. "kg", "unidad").
-- Se guarda el código SUNAT aparte en vez de reescribir abbreviation
-- para no romper lo que ya se muestra en la UI de productos/inventario.
-- Default 'NIU' (unidad) — el caso más común; se corrige por producto
-- cuando aplique (litros, kg, etc.).
alter table public.units
  add column if not exists sunat_codigo text not null default 'NIU';
comment on column public.units.sunat_codigo is
  'Catálogo 03 SUNAT (UN/ECE rec 20): NIU=unidad, KGM=kilogramo, LTR=litro, etc.';

-- Cat. 07, por línea — una venta puede mezclar ítems gravados,
-- exonerados e inafectos en el mismo comprobante. Default 10 =
-- gravado - operación onerosa, el caso normal.
alter table public.transaction_items
  add column if not exists sunat_tipo_afectacion_igv text not null default '10';
comment on column public.transaction_items.sunat_tipo_afectacion_igv is
  'Catálogo 07 SUNAT: 10=gravado, 20=exonerado, 30=inafecto, etc.';

-- Cat. 51, a nivel de comprobante. Default 0101 = venta interna.
alter table public.transactions
  add column if not exists sunat_tipo_operacion text not null default '0101';
comment on column public.transactions.sunat_tipo_operacion is
  'Catálogo 51 SUNAT: 0101=venta interna, 0200=exportación, etc.';
