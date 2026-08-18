-- Bug encontrado al conectar 0029 (aprobación de owners) con el
-- onboarding existente: add_location inserta directo en `locations`
-- desde el cliente normal, pero esa tabla exige ser miembro real
-- (policy "org members can insert", private.is_org_member) — y
-- mientras la organización está pendiente de aprobación, quien la
-- pidió todavía NO es miembro. Sin esto, agregar una sede durante el
-- onboarding quedaría bloqueado en silencio por RLS (mismo tipo de
-- bug ya visto con organizations.business_type en el Paso 35).
create function public.request_add_location(org_id uuid, loc_name text, loc_address text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_location_id uuid;
begin
  if not exists (
    select 1 from public.pending_owner_requests
    where organization_id = org_id and user_id = auth.uid() and status = 'pending'
  ) then
    raise exception 'not authorized';
  end if;

  insert into public.locations (organization_id, name, address, created_by, created_at, updated_at)
  values (org_id, loc_name, loc_address, auth.uid(), now(), now())
  returning id into new_location_id;

  return new_location_id;
end;
$$;

revoke execute on function public.request_add_location(uuid, text, text) from public, anon;
grant execute on function public.request_add_location(uuid, text, text) to authenticated;
