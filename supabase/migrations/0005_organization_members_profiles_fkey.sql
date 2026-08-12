-- profiles.id siempre espeja a auth.users.id (vía el trigger del Paso 3),
-- así que esta FK adicional es segura y le permite a PostgREST anidar
-- profiles(...) al consultar organization_members (necesario para
-- mostrar email/nombre en la lista de miembros).
alter table public.organization_members
  add constraint organization_members_user_id_profiles_fkey
  foreign key (user_id) references public.profiles(id);
