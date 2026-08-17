-- Bug real encontrado en vivo probando el onboarding: `organizations`
-- no tiene ninguna policy de UPDATE (a propósito, desde el Paso 23 —
-- solo `update_organization_plan` puede tocarla). El `.update()`
-- directo de app/api/onboarding/chat/route.ts quedaba bloqueado en
-- silencio por RLS (0 filas afectadas, sin error) — así que
-- business_type/focus nunca se guardaban aunque el resto del flujo
-- funcionara bien. Mismo patrón que update_organization_plan: función
-- controlada, solo el dueño/admin de esa organización puede llamarla.
create function public.update_organization_profile(
  org_id uuid, p_business_type text, p_focus text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_org_admin(org_id) then
    raise exception 'not authorized';
  end if;

  update public.organizations
  set business_type = p_business_type, focus = p_focus
  where id = org_id;
end;
$$;

revoke execute on function public.update_organization_profile(uuid, text, text) from public, anon;
grant execute on function public.update_organization_profile(uuid, text, text) to authenticated;
