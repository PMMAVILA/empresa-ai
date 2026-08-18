-- Pedido del usuario: el control maestro debe poder "Ver por dentro"
-- también las organizaciones dadas de baja (archivadas) — hoy
-- admin_join_organization igual insertaba la membresía viewer, pero
-- la policy de organizations exigía deleted_at is null para
-- CUALQUIERA (incluido el propio control maestro ya unido), así que
-- el join "funcionaba" pero después rebotaba a /dashboard porque el
-- select de la organización devolvía vacío.
--
-- Se mantiene el mismo criterio de siempre (ver por dentro = ser
-- miembro real, aunque sea viewer) — solo se relaja la restricción
-- de deleted_at específicamente para el control maestro, no para
-- cualquier miembro.
drop policy "Members can view their organizations" on public.organizations;
create policy "Members can view their organizations"
  on public.organizations for select
  using (private.is_org_member(id) and (deleted_at is null or private.is_platform_admin()));
