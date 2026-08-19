-- Aprobación por excepción, no por barrera (auditoría de CX, parada 04).
--
-- Hasta acá, request_new_organization creaba la organización y una
-- solicitud pendiente, pero NINGUNA fila en organization_members. Como
-- /dashboard lista los negocios por membresía, el que acababa de
-- crearse ni siquiera aparecía: la persona terminaba el onboarding
-- conversacional y quedaba mirando "esperando la aprobación de un
-- control maestro", sin nada que abrir. Con un solo control maestro en
-- la plataforma, el camino principal de activación dependía de que esa
-- persona mirara una bandeja a mano — de noche o un domingo, el
-- cliente nuevo se quedaba afuera.
--
-- Ahora la membresía de dueño se crea junto con la organización, así
-- que se puede usar de inmediato. La solicitud se sigue registrando y
-- se sigue listando en la bandeja del control maestro, pero como
-- REVISIÓN POSTERIOR en vez de puerta previa.
--
-- Las dos funciones de resolución ya soportan este orden sin cambios:
--   · approve_owner_request hace `on conflict (organization_id,
--     user_id) do update set role = 'owner'`, así que con la membresía
--     ya creada sigue siendo válida (queda como no-op sobre el miembro
--     y sólo marca la solicitud como aprobada).
--   · reject_owner_request archiva la organización (deleted_at), y la
--     policy SELECT de organizations exige `deleted_at is null` — o
--     sea que el rechazo corta el acceso aunque exista la membresía.
--     Sigue siendo una acción de moderación efectiva.

create or replace function public.request_new_organization(org_name text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  new_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.organizations (name, created_by)
  values (org_name, auth.uid())
  returning id into new_org_id;

  -- El acceso ya no espera a la aprobación (ver cabecera).
  insert into public.organization_members (organization_id, user_id, role)
  values (new_org_id, auth.uid(), 'owner')
  on conflict (organization_id, user_id) do nothing;

  -- La solicitud queda igual: es lo que alimenta la bandeja de
  -- revisión del control maestro (list_pending_owner_requests).
  insert into public.pending_owner_requests (organization_id, user_id)
  values (new_org_id, auth.uid());

  return new_org_id;
end;
$$;
