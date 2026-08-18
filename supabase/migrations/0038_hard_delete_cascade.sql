-- Bug real reportado por el usuario: "Error al eliminar
-- organizaciones — violates foreign key constraint
-- locations_organization_id_fkey". hard_delete_organization
-- (control maestro, Parte B) hace un DELETE real sobre organizations
-- — pero de las ~24 tablas con organization_id, solo 4 tenían
-- on delete cascade (organization_members, chat_messages/
-- user_preferences, pending_owner_requests, org_view_permissions/
-- org_view_user_overrides). Las otras 20 seguían en NO ACTION (el
-- default de Postgres) y bloqueaban el DELETE apenas la organización
-- tuviera cualquier dato real — locations fue la primera en aparecer
-- porque es de las más chicas de sembrar, pero clientes, productos,
-- transacciones, etc. iban a fallar exactamente igual.
--
-- audit_logs es la única excepción a propósito: no tiene FK a
-- organizations (migración 0032) porque un registro de auditoría
-- tiene que sobrevivir a que su organización deje de existir. Todo
-- lo demás sí se borra de verdad — es lo que promete el botón
-- "Eliminar permanentemente" ("Esto SÍ borra todo de verdad").
alter table public.alerts
  drop constraint alerts_organization_id_fkey,
  add constraint alerts_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.categories
  drop constraint categories_organization_id_fkey,
  add constraint categories_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.customers
  drop constraint customers_organization_id_fkey,
  add constraint customers_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.document_embeddings
  drop constraint document_embeddings_organization_id_fkey,
  add constraint document_embeddings_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.documents
  drop constraint documents_organization_id_fkey,
  add constraint documents_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.inventory
  drop constraint inventory_organization_id_fkey,
  add constraint inventory_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.inventory_movements
  drop constraint inventory_movements_organization_id_fkey,
  add constraint inventory_movements_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.locations
  drop constraint locations_organization_id_fkey,
  add constraint locations_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.payments
  drop constraint payments_organization_id_fkey,
  add constraint payments_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.pending_document_extractions
  drop constraint pending_document_extractions_organization_id_fkey,
  add constraint pending_document_extractions_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.photo_embeddings
  drop constraint photo_embeddings_organization_id_fkey,
  add constraint photo_embeddings_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.photos
  drop constraint photos_organization_id_fkey,
  add constraint photos_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.products
  drop constraint products_organization_id_fkey,
  add constraint products_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.reports
  drop constraint reports_organization_id_fkey,
  add constraint reports_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.suppliers
  drop constraint suppliers_organization_id_fkey,
  add constraint suppliers_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.tasks
  drop constraint tasks_organization_id_fkey,
  add constraint tasks_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.transaction_items
  drop constraint transaction_items_organization_id_fkey,
  add constraint transaction_items_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.transactions
  drop constraint transactions_organization_id_fkey,
  add constraint transactions_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.units
  drop constraint units_organization_id_fkey,
  add constraint units_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.usage_counters
  drop constraint usage_counters_organization_id_fkey,
  add constraint usage_counters_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;

alter table public.whatsapp_connections
  drop constraint whatsapp_connections_organization_id_fkey,
  add constraint whatsapp_connections_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete cascade;
