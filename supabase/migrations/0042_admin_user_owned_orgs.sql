-- organization_members.user_id ya es on delete cascade — borrar un
-- usuario borra su membresía sin error, incluso si es owner. Eso deja
-- a la organización sin dueño/a en silencio (nadie con rol 'owner').
-- Antes de permitir el borrado permanente, la UI usa esto para
-- avisar y bloquear si hace falta reasignar el owner primero.
create function public.admin_user_owned_active_orgs(target_user_id uuid)
returns table (organization_id uuid, org_name text)
language sql security definer set search_path = '' stable as $$
  select o.id, o.name
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = target_user_id
    and m.role = 'owner'
    and o.deleted_at is null
    and private.is_platform_admin();
$$;

revoke execute on function public.admin_user_owned_active_orgs(uuid) from public, anon;
grant execute on function public.admin_user_owned_active_orgs(uuid) to authenticated;
