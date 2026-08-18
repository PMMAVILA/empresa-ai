-- app/admin/org/[id] necesita mostrar la matriz de vistas por rol de
-- CUALQUIER organización, pero el control maestro no es
-- necesariamente miembro de ella (la policy select de
-- org_view_permissions exige is_org_member). Mismo patrón que
-- admin_list_members.
create function public.admin_list_view_permissions(org_id uuid)
returns table (role text, view_key text)
language sql security definer set search_path = '' stable as $$
  select v.role, v.view_key
  from public.org_view_permissions v
  where v.organization_id = org_id and private.is_platform_admin();
$$;

revoke execute on function public.admin_list_view_permissions(uuid) from public, anon;
grant execute on function public.admin_list_view_permissions(uuid) to authenticated;
