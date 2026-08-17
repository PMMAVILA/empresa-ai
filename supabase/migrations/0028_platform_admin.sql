-- Control maestro de plataforma (pedido explícito del usuario, ver
-- README). NO existía ningún concepto de admin de plataforma hasta
-- ahora — todo el sistema de roles es dentro de una organización.
-- Se resuelve con el mismo criterio de siempre: nunca aflojar RLS ni
-- usar el service role para leer datos ajenos por atajo, cada
-- capacidad nueva pasa por una función security definer que valida
-- explícitamente quién puede llamarla.

-- Tabla de admins de plataforma. RLS activada, a propósito SIN
-- ninguna policy: nadie la lee ni la escribe vía cliente normal, ni
-- siquiera el propio admin — solo la consultan las funciones
-- security definer de abajo. El único alta posible es un INSERT
-- manual por SQL directo (nunca desde la app): el perfil de control
-- maestro no se puede auto-otorgar.
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;

create function private.is_platform_admin() returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- Única función expuesta sobre platform_admins: solo informa si el
-- que llama es admin (no filtra la lista de admins), por eso es
-- segura de exponer a cualquier autenticado — la usa el frontend
-- para gatear /admin.
create function public.am_i_platform_admin() returns boolean
language sql security definer set search_path = '' stable as $$
  select private.is_platform_admin();
$$;

revoke execute on function public.am_i_platform_admin() from public, anon;
grant execute on function public.am_i_platform_admin() to authenticated;

-- Soft-delete de organizaciones. Nunca un DELETE real: el trigger
-- private.log_audit() en un DELETE de organizations arrastra (vía
-- cascade de organization_members) a que is_org_member() ya no
-- encuentre ningún miembro para ese org_id, dejando el propio
-- audit_log de ese borrado permanentemente ilegible (bug ya
-- documentado). Con deleted_at la fila nunca desaparece, el cascade
-- nunca dispara, y de paso respeta la regla de "no perder
-- información" (sección 47 de la spec) mejor que un borrado real.
alter table public.organizations add column deleted_at timestamptz;

drop policy "Members can view their organizations" on public.organizations;
create policy "Members can view their organizations"
  on public.organizations for select
  using (private.is_org_member(id) and deleted_at is null);

create function public.soft_delete_organization(org_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_org_admin(org_id) or private.is_platform_admin()) then
    raise exception 'not authorized';
  end if;
  update public.organizations set deleted_at = now() where id = org_id;
end;
$$;

revoke execute on function public.soft_delete_organization(uuid) from public, anon;
grant execute on function public.soft_delete_organization(uuid) to authenticated;

-- Restaurar: solo control maestro (el dueño/a no lo pidió para su
-- propia organización, solo borrarla).
create function public.restore_organization(org_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;
  update public.organizations set deleted_at = null where id = org_id;
end;
$$;

revoke execute on function public.restore_organization(uuid) from public, anon;
grant execute on function public.restore_organization(uuid) to authenticated;

-- Sacar gente de un equipo: pedido explícito del usuario — dueño/a y
-- manager de esa organización, o control maestro. No cualquier
-- "admin" — específicamente owner/manager. Guarda al último owner
-- para nunca dejar una organización huérfana.
create function public.remove_organization_member(org_id uuid, member_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target_role text;
  owner_count integer;
begin
  if not (
    private.is_platform_admin()
    or exists (
      select 1 from public.organization_members
      where organization_id = org_id and user_id = auth.uid() and role in ('owner','manager')
    )
  ) then
    raise exception 'not authorized';
  end if;

  select role into target_role from public.organization_members
    where organization_id = org_id and user_id = member_user_id;

  if target_role is null then
    raise exception 'member not found';
  end if;

  if target_role = 'owner' then
    select count(*) into owner_count from public.organization_members
      where organization_id = org_id and role = 'owner';
    if owner_count <= 1 then
      raise exception 'cannot remove the last owner';
    end if;
  end if;

  delete from public.organization_members
    where organization_id = org_id and user_id = member_user_id;
end;
$$;

revoke execute on function public.remove_organization_member(uuid, uuid) from public, anon;
grant execute on function public.remove_organization_member(uuid, uuid) to authenticated;

-- "Ver datos de los clientes": el control maestro se une como
-- miembro real y transparente (rol viewer, el más restrictivo) —
-- pasa por los triggers estándar, queda auditado como cualquier alta
-- real, y ve el negocio por dentro con las pantallas de siempre. Sin
-- ningún visor aparte que bypasee RLS para leer datos crudos.
create function public.admin_join_organization(org_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;
  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, auth.uid(), 'viewer')
  on conflict (organization_id, user_id) do nothing;
end;
$$;

revoke execute on function public.admin_join_organization(uuid) from public, anon;
grant execute on function public.admin_join_organization(uuid) to authenticated;

create function public.admin_leave_organization(org_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized';
  end if;
  delete from public.organization_members
    where organization_id = org_id and user_id = auth.uid();
end;
$$;

revoke execute on function public.admin_leave_organization(uuid) from public, anon;
grant execute on function public.admin_leave_organization(uuid) to authenticated;

-- Panel /admin: listar todas las organizaciones (incluidas las
-- borradas) y los miembros de cualquiera — solo control maestro.
create function public.admin_list_organizations()
returns table (
  id uuid, name text, plan text, business_type text,
  deleted_at timestamptz, created_at timestamptz, member_count bigint
)
language sql security definer set search_path = '' stable as $$
  select o.id, o.name, o.plan, o.business_type, o.deleted_at, o.created_at,
    (select count(*) from public.organization_members m where m.organization_id = o.id) as member_count
  from public.organizations o
  where private.is_platform_admin()
  order by o.created_at desc;
$$;

revoke execute on function public.admin_list_organizations() from public, anon;
grant execute on function public.admin_list_organizations() to authenticated;

create function public.admin_list_members(org_id uuid)
returns table (member_id uuid, user_id uuid, email text, full_name text, role text)
language sql security definer set search_path = '' stable as $$
  select m.id, m.user_id, u.email, p.full_name, m.role
  from public.organization_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = org_id and private.is_platform_admin()
  order by m.created_at asc;
$$;

revoke execute on function public.admin_list_members(uuid) from public, anon;
grant execute on function public.admin_list_members(uuid) to authenticated;

-- El control maestro también puede cambiar el plan de cualquier
-- organización desde el panel de admin (mismo criterio: "configurar
-- perfil de clientes (plan contratado)").
create or replace function public.update_organization_plan(org_id uuid, new_plan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_org_admin(org_id) or private.is_platform_admin()) then
    raise exception 'not authorized';
  end if;

  if new_plan not in ('free', 'pro', 'business') then
    raise exception 'invalid plan';
  end if;

  update public.organizations set plan = new_plan where id = org_id;
end;
$$;
