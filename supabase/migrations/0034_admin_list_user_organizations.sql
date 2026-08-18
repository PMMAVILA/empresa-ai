-- app/admin/users/[id] necesita las organizaciones de un usuario
-- puntual con su rol — el control maestro no es necesariamente
-- miembro de ellas. Mismo patrón que admin_list_members, en el otro
-- sentido (por usuario en vez de por organización).
create function public.admin_list_user_organizations(target_user_id uuid)
returns table (organization_id uuid, org_name text, role text)
language sql security definer set search_path = '' stable as $$
  select m.organization_id, o.name, m.role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = target_user_id and private.is_platform_admin()
  order by o.name asc;
$$;

revoke execute on function public.admin_list_user_organizations(uuid) from public, anon;
grant execute on function public.admin_list_user_organizations(uuid) to authenticated;
