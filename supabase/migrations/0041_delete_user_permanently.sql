-- Pedido del usuario: además de "Dar de baja" (bloquea el login sin
-- borrar nada), el control maestro necesita poder eliminar un
-- usuario permanentemente de verdad.
--
-- Mismo bug de fondo que ya se encontró y arregló para
-- hard_delete_organization (migración 0038, FK sin cascade), pero
-- acá aplicado a auth.users: `organizations.created_by`,
-- `reports.created_by` y `pending_owner_requests.resolved_by`
-- referencian auth.users(id) con `on delete no action` — un
-- auth.admin.deleteUser() real fallaría apenas la persona hubiera
-- creado una organización, un reporte, o resuelto (aprobado/
-- rechazado) una solicitud de owner como control maestro. A
-- diferencia de organization_members (que sí debe desaparecer del
-- todo — cascade), estas tres son solo metadata de "quién lo hizo":
-- perder la referencia no rompe nada, así que pasan a `set null` en
-- vez de bloquear el borrado.
alter table public.organizations
  drop constraint organizations_created_by_fkey,
  add constraint organizations_created_by_fkey
    foreign key (created_by) references auth.users(id) on delete set null;

alter table public.reports
  drop constraint reports_created_by_fkey,
  add constraint reports_created_by_fkey
    foreign key (created_by) references auth.users(id) on delete set null;

alter table public.pending_owner_requests
  drop constraint pending_owner_requests_resolved_by_fkey,
  add constraint pending_owner_requests_resolved_by_fkey
    foreign key (resolved_by) references auth.users(id) on delete set null;
