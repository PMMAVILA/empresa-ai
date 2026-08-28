-- Facturación electrónica SUNAT directa (docs/plan-facturacion-sunat.md,
-- Día 6). `update_organization_fiscal` (0053_emisor_por_organizacion.sql)
-- no cubría ubigueo/departamento/provincia/distrito — se agregaron
-- recién en 0057_sunat_direccion_y_storage.sql (Día 3) y hasta ahora
-- no había ninguna UI ni RPC para cargarlos. Sin esto, emitir()
-- rechaza con "falta el ubigeo de la organización" sin que el admin
-- tenga cómo arreglarlo.
create or replace function public.update_organization_fiscal(
  org_id uuid, p_ruc text default null, p_razon_social text default null,
  p_nombre_comercial text default null, p_domicilio_fiscal text default null,
  p_ubigueo text default null, p_departamento text default null,
  p_provincia text default null, p_distrito text default null
)
returns void language plpgsql security definer set search_path to '' as $$
declare
  mi_rol text;
  ruc_limpio text := nullif(btrim(coalesce(p_ruc, '')), '');
  ubigueo_limpio text := nullif(btrim(coalesce(p_ubigueo, '')), '');
begin
  select role into mi_rol from public.organization_members
  where organization_id = org_id and user_id = auth.uid();

  if mi_rol is null or mi_rol not in ('owner', 'admin') then
    raise exception 'sólo el dueño o un admin pueden cambiar los datos fiscales';
  end if;

  if ruc_limpio is not null and ruc_limpio !~ '^\d{11}$' then
    raise exception 'el RUC tiene que ser de once dígitos';
  end if;
  if ubigueo_limpio is not null and ubigueo_limpio !~ '^\d{6}$' then
    raise exception 'el ubigeo tiene que ser de seis dígitos (ej. 150101)';
  end if;

  update public.organizations
  set ruc = ruc_limpio,
      razon_social = nullif(btrim(coalesce(p_razon_social, '')), ''),
      nombre_comercial = nullif(btrim(coalesce(p_nombre_comercial, '')), ''),
      domicilio_fiscal = nullif(btrim(coalesce(p_domicilio_fiscal, '')), ''),
      ubigueo = ubigueo_limpio,
      departamento = nullif(btrim(coalesce(p_departamento, '')), ''),
      provincia = nullif(btrim(coalesce(p_provincia, '')), ''),
      distrito = nullif(btrim(coalesce(p_distrito, '')), '')
  where id = org_id;
end;
$$;

-- El overload de 5 parámetros queda huérfano — hay que borrarlo
-- explícitamente antes de crear el de 9 (incluye p_ruc como 2do
-- parámetro en ambos, así que no son la misma firma pero conviven mal
-- si algo llama sin nombrar los argumentos).
drop function if exists public.update_organization_fiscal(uuid, text, text, text, text);

revoke all on function public.update_organization_fiscal(uuid, text, text, text, text, text, text, text, text) from public;
grant execute on function public.update_organization_fiscal(uuid, text, text, text, text, text, text, text, text) to authenticated;
