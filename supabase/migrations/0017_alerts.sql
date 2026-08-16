-- Paso 20: Alertas inteligentes (sección 21 de la especificación).
-- Alcance de esta migración: solo alertas financieras generadas desde
-- cuentas por pagar vencidas (ver README para el resto de tipos de la
-- spec — inventario/ventas/clientes/documentos/tareas/proyectos/
-- producción quedan fuera: no hay campo de stock mínimo en products,
-- ni entidades de tareas/proyectos/producción todavía). El check de
-- `type` incluye los 9 tipos de la spec de una para no tener que
-- migrar de nuevo cuando se agreguen los demás.

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  type text not null check (type in
    ('financiera', 'inventario', 'ventas', 'proveedores', 'clientes', 'documentos', 'tareas', 'proyectos', 'produccion')),
  priority text not null check (priority in ('info', 'low', 'medium', 'high', 'critical')),
  message text not null,
  related_entity_type text,
  related_entity_id uuid,
  dismissed_at timestamptz,
  dismissed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (organization_id, type, related_entity_id)
);

create trigger set_business_insert before insert on public.alerts
  for each row execute function private.handle_business_insert();
create trigger set_business_update before update on public.alerts
  for each row execute function private.handle_business_update();

alter table public.alerts enable row level security;

create policy "org members can read" on public.alerts
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.alerts
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.alerts
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.alerts
  for delete using (private.is_org_admin(organization_id));

-- Auditoría automática (Paso 9) — base "controlada y auditable" para
-- el descarte de alertas (quién descartó qué y cuándo queda en
-- audit_logs sin código extra).
create trigger log_audit after insert or update or delete on public.alerts
  for each row execute function private.log_audit();
