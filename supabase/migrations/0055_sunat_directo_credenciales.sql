-- Facturación electrónica SUNAT directa (docs/plan-facturacion-sunat.md,
-- Día 1). Credenciales para firmar y enviar comprobantes a SUNAT en
-- nombre de la organización: usuario/clave SOL y el certificado
-- digital (.pfx) con su contraseña. El RUC no se repite acá — ya vive
-- en organizations.ruc (0052_comprobantes.sql).
--
-- Esto es más sensible que cualquier tabla de negocio existente — una
-- clave SOL filtrada permite firmar documentos tributarios a nombre de
-- la empresa ante SUNAT. Por eso se aparta del "Patrón de tablas de
-- negocio" en dos puntos a propósito:
--   1) los tres secretos (clave SOL, contraseña del .pfx, el .pfx en
--      sí) se guardan cifrados con AES-256-GCM en la capa de
--      aplicación (lib/sunat/crypto.ts) — la base nunca ve texto
--      plano, ni siquiera alguien con acceso directo a la BD lo lee
--      sin la clave de cifrado (env var, fuera de Supabase).
--   2) RLS es solo owner/admin — no "cualquier miembro" como el
--      patrón estándar. Nadie más de la organización necesita ver
--      esto. Sin función RPC intermedia: el cifrado ya pasa por la
--      aplicación, así que las policies de la tabla alcanzan.
create table public.organization_sunat_credentials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,

  ambiente text not null default 'beta' check (ambiente in ('beta', 'produccion')),

  sol_usuario text not null,
  sol_clave_cifrada bytea not null,
  sol_clave_iv bytea not null,
  sol_clave_tag bytea not null,

  -- El certificado se sube recién en el Día 6 (UI) — nullable hasta
  -- entonces. Sin certificado válido no se puede emitir, así que
  -- lib/sunat/directo.ts debe verificar esto antes de intentar.
  certificado_pfx_cifrado bytea,
  certificado_pfx_iv bytea,
  certificado_pfx_tag bytea,
  certificado_clave_cifrada bytea,
  certificado_clave_iv bytea,
  certificado_clave_tag bytea,
  certificado_vence_el date,

  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid,

  constraint certificado_completo_o_vacio check (
    (certificado_pfx_cifrado is null) = (certificado_pfx_iv is null)
    and (certificado_pfx_cifrado is null) = (certificado_pfx_tag is null)
    and (certificado_pfx_cifrado is null) = (certificado_clave_cifrada is null)
    and (certificado_clave_cifrada is null) = (certificado_clave_iv is null)
    and (certificado_clave_cifrada is null) = (certificado_clave_tag is null)
  )
);

create trigger set_business_insert before insert on public.organization_sunat_credentials
  for each row execute function private.handle_business_insert();
create trigger set_business_update before update on public.organization_sunat_credentials
  for each row execute function private.handle_business_update();

alter table public.organization_sunat_credentials enable row level security;

create policy "org admins can read sunat credentials"
  on public.organization_sunat_credentials for select
  using (private.is_org_admin(organization_id));
create policy "org admins can insert sunat credentials"
  on public.organization_sunat_credentials for insert
  with check (private.is_org_admin(organization_id));
create policy "org admins can update sunat credentials"
  on public.organization_sunat_credentials for update
  using (private.is_org_admin(organization_id))
  with check (private.is_org_admin(organization_id));
create policy "org admins can delete sunat credentials"
  on public.organization_sunat_credentials for delete
  using (private.is_org_admin(organization_id));
