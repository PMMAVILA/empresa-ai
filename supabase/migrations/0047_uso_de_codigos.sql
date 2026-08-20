-- Contador de usos de un código de campaña.
--
-- Va como función y no como un update desde la app porque leer
-- used_count, sumarle uno y escribirlo son tres pasos: dos cajas
-- cobrando al mismo tiempo con el mismo código pisan el resultado y el
-- tope de usos deja de valer. Acá el incremento es atómico.
--
-- Devuelve el used_count nuevo, o null si el código no existe en esa
-- organización — así quien llama puede distinguir "no se contó" de
-- "se contó".
create or replace function public.registrar_uso_de_codigo(
  org_id uuid,
  p_code text
)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  nuevo integer;
begin
  if not private.is_org_member(org_id) then
    raise exception 'no pertenece a esta organización';
  end if;

  update public.campaign_codes
  set used_count = used_count + 1
  where organization_id = org_id
    and upper(code) = upper(btrim(p_code))
  returning used_count into nuevo;

  return nuevo;
end;
$$;

revoke all on function public.registrar_uso_de_codigo(uuid, text) from public;
grant execute on function public.registrar_uso_de_codigo(uuid, text) to authenticated;
