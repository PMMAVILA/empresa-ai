-- Control maestro — Parte B (pedido explícito del usuario, ver
-- README): aprobación de owners nuevos, vistas por rol, gestión de
-- usuarios y borrado permanente de organizaciones.

-- ============================================================
-- 1) Aprobación de owners nuevos
-- ============================================================
-- A propósito NO se toca organization_members para modelar "pendiente"
-- — casi todo el proyecto (RLS de una docena de tablas, is_org_member,
-- assertRole) asume que "existe la fila = es miembro real". En vez de
-- eso: la organización se crea, pero la membresía owner recién se
-- inserta cuando el control maestro aprueba. Mientras tanto nadie es
-- miembro, así que la organización ya es invisible para todos vía la
-- RLS existente — no hace falta ningún estado nuevo en organizations.
create table public.pending_owner_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id)
);

alter table public.pending_owner_requests enable row level security;

create policy "Requester or platform admin can view their request"
  on public.pending_owner_requests for select
  using (user_id = auth.uid() or private.is_platform_admin());

-- Reemplaza el uso de create_organization desde el onboarding con IA:
-- mismo insert en organizations, pero sin membresía owner inicial.
create function public.request_new_organization(org_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.organizations (name, created_by)
  values (org_name, auth.uid())
  returning id into new_org_id;

  insert into public.pending_owner_requests (organization_id, user_id)
  values (new_org_id, auth.uid());

  return new_org_id;
end;
$$;

revoke execute on function public.request_new_organization(text) from public, anon;
grant execute on function public.request_new_organization(text) to authenticated;

create function public.approve_owner_request(request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req record;
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;

  select * into req from public.pending_owner_requests where id = request_id and status = 'pending';
  if req.id is null then
    raise exception 'request not found or already resolved';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (req.organization_id, req.user_id, 'owner')
  on conflict (organization_id, user_id) do update set role = 'owner';

  update public.pending_owner_requests
    set status = 'approved', resolved_at = now(), resolved_by = auth.uid()
    where id = request_id;
end;
$$;

revoke execute on function public.approve_owner_request(uuid) from public, anon;
grant execute on function public.approve_owner_request(uuid) to authenticated;

-- Rechazar archiva la organización (soft-delete, nunca se pierde
-- información) en vez de borrarla — el control maestro puede
-- restaurarla a mano después si fue un error.
create function public.reject_owner_request(request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  req record;
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;

  select * into req from public.pending_owner_requests where id = request_id and status = 'pending';
  if req.id is null then
    raise exception 'request not found or already resolved';
  end if;

  update public.organizations set deleted_at = now() where id = req.organization_id;

  update public.pending_owner_requests
    set status = 'rejected', resolved_at = now(), resolved_by = auth.uid()
    where id = request_id;
end;
$$;

revoke execute on function public.reject_owner_request(uuid) from public, anon;
grant execute on function public.reject_owner_request(uuid) to authenticated;

-- Fuente de "Tareas de control maestro" para esta pasada — pensada
-- para poder sumar otros tipos de tarea después sin romper nada.
create function public.list_pending_owner_requests()
returns table (
  request_id uuid, organization_id uuid, org_name text, business_type text,
  requester_email text, requester_name text, created_at timestamptz
)
language sql security definer set search_path = '' stable as $$
  select r.id, r.organization_id, o.name, o.business_type, u.email, p.full_name, r.created_at
  from public.pending_owner_requests r
  join public.organizations o on o.id = r.organization_id
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  where r.status = 'pending' and private.is_platform_admin()
  order by r.created_at asc;
$$;

revoke execute on function public.list_pending_owner_requests() from public, anon;
grant execute on function public.list_pending_owner_requests() to authenticated;

-- ============================================================
-- 2) Vistas por rol (org_view_permissions) — sección 36 / Parte B,
--    diferida antes, ahora se retoma junto con lo de arriba.
-- ============================================================
-- Diseño de "denegación explícita": la ausencia de fila significa
-- "permitido" — evita tener que sembrar 16 vistas × 6 roles por
-- organización. owner nunca puede figurar acá (siempre ve todo).
create table public.org_view_permissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role text not null check (role in ('admin','manager','accountant','employee','viewer')),
  view_key text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, role, view_key)
);

alter table public.org_view_permissions enable row level security;

-- Solo lectura para miembros — OrgShell necesita esto para filtrar su
-- propio menú. Sin policies de escritura: solo por la función de abajo.
create policy "Members can view their org's view permissions"
  on public.org_view_permissions for select
  using (private.is_org_member(organization_id));

create function public.set_org_view_permission(org_id uuid, p_role text, p_view_key text, allowed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_org_admin(org_id) or private.is_platform_admin()) then
    raise exception 'not authorized';
  end if;

  if p_role = 'owner' then
    raise exception 'owner always has full access';
  end if;

  if allowed then
    delete from public.org_view_permissions
      where organization_id = org_id and role = p_role and view_key = p_view_key;
  else
    insert into public.org_view_permissions (organization_id, role, view_key)
    values (org_id, p_role, p_view_key)
    on conflict (organization_id, role, view_key) do nothing;
  end if;
end;
$$;

revoke execute on function public.set_org_view_permission(uuid, text, text, boolean) from public, anon;
grant execute on function public.set_org_view_permission(uuid, text, text, boolean) to authenticated;

-- ============================================================
-- 3) Gestión de usuarios (control maestro)
-- ============================================================
create function public.admin_list_users()
returns table (
  id uuid, email text, full_name text, created_at timestamptz,
  banned_until timestamptz, org_count bigint
)
language sql security definer set search_path = '' stable as $$
  select u.id, u.email, p.full_name, u.created_at, u.banned_until,
    (select count(*) from public.organization_members m where m.user_id = u.id) as org_count
  from auth.users u
  left join public.profiles p on p.id = u.id
  where private.is_platform_admin()
  order by u.created_at desc;
$$;

revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

-- A diferencia de add_organization_member (exige email + ser admin de
-- ESA organización puntual), esta recibe user_id directo y es de uso
-- exclusivo del control maestro sobre cualquier organización — para
-- editar el rol de alguien desde /admin/users.
create function public.admin_set_member_role(org_id uuid, member_user_id uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;

  if new_role not in ('owner','admin','manager','accountant','employee','viewer') then
    raise exception 'invalid role';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, member_user_id, new_role)
  on conflict (organization_id, user_id) do update set role = excluded.role;
end;
$$;

revoke execute on function public.admin_set_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.admin_set_member_role(uuid, uuid, text) to authenticated;

-- ============================================================
-- 4) Organizaciones: creación directa + borrado permanente
-- ============================================================
-- Para cuando el control maestro arma una organización él mismo (ej.
-- durante una llamada) sin pasar por el onboarding con IA. Sin
-- membresía inicial — el owner se asigna después desde /admin/users
-- (admin_set_member_role) o add_organization_member (ver abajo).
create function public.admin_create_organization(org_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_org_id uuid;
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;

  insert into public.organizations (name, created_by)
  values (org_name, auth.uid())
  returning id into new_org_id;

  return new_org_id;
end;
$$;

revoke execute on function public.admin_create_organization(text) from public, anon;
grant execute on function public.admin_create_organization(text) to authenticated;

-- El control maestro no es necesariamente miembro de la organización
-- que acaba de crear — se extiende la autorización de
-- add_organization_member (Paso 4, con el cupo de plan del Paso 23)
-- para que también la pueda usar directo si ya conoce el email.
create or replace function public.add_organization_member(org_id uuid, member_email text, member_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_user_id uuid;
  new_member_id uuid;
  org_plan text;
  member_count integer;
  member_limit integer;
begin
  if not (private.is_org_admin(org_id) or private.is_platform_admin()) then
    raise exception 'not authorized';
  end if;

  if member_role not in ('owner','admin','manager','accountant','employee','viewer') then
    raise exception 'invalid role';
  end if;

  select id into target_user_id from auth.users where email = member_email;
  if target_user_id is null then
    raise exception 'user not found — must already have an account';
  end if;

  select plan into org_plan from public.organizations where id = org_id;
  member_limit := case org_plan when 'free' then 3 when 'pro' then 10 else null end;

  if member_limit is not null then
    select count(*) into member_count from public.organization_members where organization_id = org_id;
    if member_count >= member_limit and not exists (
      select 1 from public.organization_members where organization_id = org_id and user_id = target_user_id
    ) then
      raise exception 'plan member limit reached (%): upgrade to add more members', org_plan;
    end if;
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, target_user_id, member_role)
  on conflict (organization_id, user_id) do update set role = excluded.role
  returning id into new_member_id;

  return new_member_id;
end;
$$;

-- Borrado permanente: bug ya documentado (borrar una organización
-- rompe en cascada la membresía, dejando su propia auditoría
-- ilegible para siempre) resuelto de raíz acá — el control maestro
-- pasa a poder leer audit_logs de cualquier organización sin
-- necesitar ser miembro de ella. Con esto, ya no importa que el
-- cascade a organization_members deje la organización sin miembros.
drop policy "org members can read audit logs" on public.audit_logs;
create policy "org members can read audit logs"
  on public.audit_logs for select
  using (private.is_org_member(organization_id) or private.is_platform_admin());

-- Exige que la organización ya esté archivada — doble confirmación
-- contra un clic accidental sobre algo irreversible.
create function public.hard_delete_organization(org_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  is_archived boolean;
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;

  select (deleted_at is not null) into is_archived from public.organizations where id = org_id;
  if is_archived is null then
    raise exception 'organization not found';
  end if;
  if not is_archived then
    raise exception 'archivá la organización primero';
  end if;

  delete from public.organizations where id = org_id;
end;
$$;

revoke execute on function public.hard_delete_organization(uuid) from public, anon;
grant execute on function public.hard_delete_organization(uuid) to authenticated;
