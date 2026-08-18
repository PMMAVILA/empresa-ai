-- Control maestro — Parte C: excepciones de vista por usuario.
-- org_view_permissions (Parte B) sigue siendo la base por rol; esto
-- suma ajustes puntuales por persona sin tocar a nadie más de su
-- rol. A diferencia de org_view_permissions (ausencia de fila =
-- siempre permitido), acá la fila puede ir en cualquier sentido: la
-- ausencia de fila simplemente hereda lo que diga el rol.
create table public.org_view_user_overrides (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  view_key text not null,
  allowed boolean not null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id, view_key)
);

alter table public.org_view_user_overrides enable row level security;

-- El propio usuario necesita leer las suyas (requireOrgView las
-- aplica sobre lo que diga su rol); owner/admin de esa organización y
-- el control maestro necesitan verlas todas para el editor. Sin
-- policies de escritura — solo por la función de abajo.
create policy "Self, org admins or platform admin can view overrides"
  on public.org_view_user_overrides for select
  using (
    user_id = auth.uid()
    or private.is_org_admin(organization_id)
    or private.is_platform_admin()
  );

create function public.set_org_view_user_override(
  org_id uuid, target_user_id uuid, p_view_key text, override text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target_role text;
begin
  if not (private.is_org_admin(org_id) or private.is_platform_admin()) then
    raise exception 'not authorized';
  end if;

  select role into target_role from public.organization_members
    where organization_id = org_id and user_id = target_user_id;

  if target_role is null then
    raise exception 'user is not a member of this organization';
  end if;
  if target_role = 'owner' then
    raise exception 'owner always has full access';
  end if;

  if override = 'inherit' then
    delete from public.org_view_user_overrides
      where organization_id = org_id and user_id = target_user_id and view_key = p_view_key;
  elsif override = 'allow' then
    insert into public.org_view_user_overrides (organization_id, user_id, view_key, allowed)
    values (org_id, target_user_id, p_view_key, true)
    on conflict (organization_id, user_id, view_key) do update set allowed = true;
  elsif override = 'deny' then
    insert into public.org_view_user_overrides (organization_id, user_id, view_key, allowed)
    values (org_id, target_user_id, p_view_key, false)
    on conflict (organization_id, user_id, view_key) do update set allowed = false;
  else
    raise exception 'invalid override value: %', override;
  end if;
end;
$$;

revoke execute on function public.set_org_view_user_override(uuid, uuid, text, text) from public, anon;
grant execute on function public.set_org_view_user_override(uuid, uuid, text, text) to authenticated;

-- Mismo patrón que admin_list_view_permissions — el control maestro
-- no es necesariamente miembro de la organización que gestiona.
create function public.admin_list_view_user_overrides(org_id uuid)
returns table (user_id uuid, view_key text, allowed boolean)
language sql security definer set search_path = '' stable as $$
  select v.user_id, v.view_key, v.allowed
  from public.org_view_user_overrides v
  where v.organization_id = org_id and private.is_platform_admin();
$$;

revoke execute on function public.admin_list_view_user_overrides(uuid) from public, anon;
grant execute on function public.admin_list_view_user_overrides(uuid) to authenticated;
