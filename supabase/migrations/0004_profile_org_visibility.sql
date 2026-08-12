-- Permite que los miembros de una misma organización se vean entre sí
-- (email, nombre) — necesario para la lista de miembros del Paso 4.
-- Antes de esto, la policy de profiles del Paso 3 solo dejaba ver el
-- propio perfil.
create function private.shares_organization_with(target_user_id uuid) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (
    select 1 from public.organization_members om1
    join public.organization_members om2 on om1.organization_id = om2.organization_id
    where om1.user_id = auth.uid() and om2.user_id = target_user_id
  );
$$;

create policy "Org members can view fellow members' profiles"
  on public.profiles for select
  using (private.shares_organization_with(id));
