-- Sincroniza el repo con lo que ya está aplicado en producción
-- (migración remota "emisor_por_organizacion", 20260825012523) — igual
-- que 0052, se hizo directo contra la base y quedó fuera de git.
-- Contenido exacto, sin cambios. Esta es la parte específica de
-- Nubefact (organization_billing con api_token en texto plano) que
-- 0054_retirar_nubefact.sql revierte a continuación — se deja acá tal
-- cual quedó aplicada para que el historial de migraciones refleje la
-- realidad, no una versión editada.

create table if not exists public.organization_billing (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  proveedor text not null default 'nubefact' check (proveedor in ('nubefact')),
  api_url text,
  api_token text,
  es_prueba boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.organization_billing enable row level security;

create or replace function public.guardar_credenciales_emisor(
  org_id uuid, p_api_url text, p_api_token text, p_es_prueba boolean default true
)
returns void language plpgsql security definer set search_path to '' as $$
declare mi_rol text;
begin
  select role into mi_rol from public.organization_members
  where organization_id = org_id and user_id = auth.uid();

  if mi_rol is null or mi_rol not in ('owner', 'admin') then
    raise exception 'sólo el dueño o un admin pueden configurar el emisor electrónico';
  end if;

  insert into public.organization_billing (organization_id, api_url, api_token, es_prueba, updated_by)
  values (org_id, nullif(btrim(p_api_url), ''), nullif(btrim(p_api_token), ''), p_es_prueba, auth.uid())
  on conflict (organization_id) do update
  set api_url = excluded.api_url,
      api_token = coalesce(excluded.api_token, public.organization_billing.api_token),
      es_prueba = excluded.es_prueba,
      updated_at = now(),
      updated_by = auth.uid();
end;
$$;

revoke all on function public.guardar_credenciales_emisor(uuid, text, text, boolean) from public;
grant execute on function public.guardar_credenciales_emisor(uuid, text, text, boolean) to authenticated;

create or replace function public.estado_emisor(org_id uuid)
returns table (configurado boolean, proveedor text, es_prueba boolean, actualizado timestamptz)
language plpgsql security definer set search_path to '' as $$
begin
  if not private.is_org_member(org_id) then
    raise exception 'no pertenece a esta organización';
  end if;

  return query
  select (b.api_token is not null and b.api_url is not null), b.proveedor, b.es_prueba, b.updated_at
  from public.organization_billing b
  where b.organization_id = org_id;
end;
$$;

revoke all on function public.estado_emisor(uuid) from public;
grant execute on function public.estado_emisor(uuid) to authenticated;

comment on column public.organizations.emisor_proveedor is
  'Obsoleta desde 0053 — el proveedor vive en organization_billing.';

create unique index if not exists organizations_ruc_unico
  on public.organizations (ruc)
  where ruc is not null and deleted_at is null;

create or replace function public.request_new_organization(
  org_name text,
  p_ruc text default null,
  p_razon_social text default null,
  p_domicilio_fiscal text default null
)
returns uuid language plpgsql security definer set search_path to '' as $$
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
  values (org_name, ruc_limpio,
          nullif(btrim(coalesce(p_razon_social, '')), ''),
          nullif(btrim(coalesce(p_domicilio_fiscal, '')), ''),
          auth.uid())
  returning id into new_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_org_id, auth.uid(), 'owner')
  on conflict (organization_id, user_id) do nothing;

  insert into public.pending_owner_requests (organization_id, user_id)
  values (new_org_id, auth.uid());

  return new_org_id;
end;
$$;

drop function if exists public.request_new_organization(text);

create or replace function public.update_organization_fiscal(
  org_id uuid, p_ruc text default null, p_razon_social text default null,
  p_nombre_comercial text default null, p_domicilio_fiscal text default null
)
returns void language plpgsql security definer set search_path to '' as $$
declare
  mi_rol text;
  ruc_limpio text := nullif(btrim(coalesce(p_ruc, '')), '');
begin
  select role into mi_rol from public.organization_members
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
