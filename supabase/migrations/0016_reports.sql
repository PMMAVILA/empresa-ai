-- Paso 19: Reportes con storytelling (sección 23 de la especificación).
-- Se persisten (no se recalculan en cada visita): la narrativa sale de
-- un LLM (cuota limitada), y el propio ejemplo de la spec ("Resumen de
-- agosto") lee como un documento guardado, no una vista efímera.

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  period_type text not null check (period_type in ('daily','weekly','monthly','quarterly','annual','custom')),
  period_start date not null,
  period_end date not null,
  metrics jsonb not null,
  narrative text not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

alter table public.reports enable row level security;

create policy "org members can read" on public.reports
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.reports
  for insert with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.reports
  for delete using (private.is_org_admin(organization_id));
