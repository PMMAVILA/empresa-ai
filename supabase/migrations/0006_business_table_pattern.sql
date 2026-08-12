-- Triggers genéricos reusables por cualquier tabla de negocio futura
-- (Paso 6+). Autocompletan columnas de auditoría y bloquean cambios
-- de organization_id/created_by/created_at después de creada la fila,
-- para que un UPDATE nunca pueda "mover" un registro a otra
-- organización (aislamiento multi-tenant). Ver README.md, sección
-- "Patrón de tablas de negocio", para cómo usarlos en una tabla nueva.
create function private.handle_business_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := auth.uid();
  new.updated_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

create function private.handle_business_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.organization_id := old.organization_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
