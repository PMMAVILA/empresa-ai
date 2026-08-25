-- Retira la integración con Nubefact que quedó aplicada en producción
-- sin pasar por revisión (0053_emisor_por_organizacion.sql) — decisión
-- explícita: este proyecto sigue la Opción 4 del plan
-- (docs/plan-facturacion-sunat.md), emisión directa contra SUNAT, no
-- un PSE de terceros. `organization_billing` estaba vacía en
-- producción (0 filas verificadas antes de este cambio) — no hay datos
-- que migrar ni perder.
--
-- De paso se retira una vulnerabilidad real que traía esa tabla:
-- `api_token` se guardaba en texto plano. El reemplazo
-- (0055_sunat_directo_credenciales.sql) cifra todo secreto con
-- AES-256-GCM en la capa de aplicación (lib/sunat/crypto.ts).

drop function if exists public.estado_emisor(uuid);
drop function if exists public.guardar_credenciales_emisor(uuid, text, text, boolean);
drop table if exists public.organization_billing;

alter table public.organizations
  drop constraint if exists organizations_emisor_proveedor_check;
alter table public.organizations
  add constraint organizations_emisor_proveedor_check
    check (emisor_proveedor is null or emisor_proveedor in ('directo', 'ninguno'));

comment on column public.organizations.emisor_proveedor is
  'directo = SUNAT directa vía Greenter (ver organization_sunat_credentials); ninguno = sin emisión electrónica configurada.';
