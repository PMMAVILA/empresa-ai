-- Paso 21: Tareas + pg_cron real para alertas (secciones 9-10 de la
-- especificación, alcance acotado). La app corre solo en localhost
-- (sin deploy) — pg_cron no puede llamar a Next.js, así que solo se
-- automatiza lo que es SQL puro sin IA: la generación de alertas
-- financieras (Paso 20). Reportes/tareas que necesitan LLM en segundo
-- plano quedan pendientes hasta que haya una URL pública (pg_net +
-- webhook).

create extension if not exists pg_cron;

-- Espejo en SQL puro de lib/alerts/generate.ts — mismos umbrales
-- (15/30/60/90 días → low/medium/high/critical), mismo criterio de
-- "no reabrir un descarte salvo que suba la prioridad" vía el CASE en
-- el ON CONFLICT. Corre para todas las organizaciones de una (no hay
-- usuario autenticado en un cron job). security definer porque un
-- cron job no tiene sesión de auth.uid() — no se expone como RPC
-- pública, solo la ejecuta el job programado abajo.
create function private.generate_financial_alerts() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.alerts a
  where a.type = 'financiera'
    and a.related_entity_id is not null
    and not exists (
      select 1
      from public.transactions t
      left join (
        select transaction_id, sum(amount) as paid
        from public.payments group by transaction_id
      ) p on p.transaction_id = t.id
      where t.id = a.related_entity_id
        and t.type = 'expense'
        and (t.total - coalesce(p.paid, 0)) > 0.01
        and (current_date - t.transaction_date) >= 15
    );

  insert into public.alerts (organization_id, type, priority, message, related_entity_type, related_entity_id)
  select
    t.organization_id,
    'financiera',
    case
      when (current_date - t.transaction_date) >= 90 then 'critical'
      when (current_date - t.transaction_date) >= 60 then 'high'
      when (current_date - t.transaction_date) >= 30 then 'medium'
      else 'low'
    end,
    'Tenés una deuda de S/ ' || to_char(t.total - coalesce(p.paid, 0), 'FM999,999,990.00') ||
      ' con ' || coalesce(s.name, 'un proveedor') || ' desde hace ' ||
      (current_date - t.transaction_date) || ' días.',
    'transaction',
    t.id
  from public.transactions t
  left join (
    select transaction_id, sum(amount) as paid
    from public.payments group by transaction_id
  ) p on p.transaction_id = t.id
  left join public.suppliers s on s.id = t.supplier_id
  where t.type = 'expense'
    and (t.total - coalesce(p.paid, 0)) > 0.01
    and (current_date - t.transaction_date) >= 15
  on conflict (organization_id, type, related_entity_id) do update set
    message = excluded.message,
    priority = excluded.priority,
    dismissed_at = case
      when excluded.priority is distinct from public.alerts.priority then null
      else public.alerts.dismissed_at
    end,
    updated_at = now();
end;
$$;

revoke execute on function private.generate_financial_alerts() from public, anon, authenticated;

select cron.schedule(
  'generate-financial-alerts-daily',
  '0 8 * * *',
  $$select private.generate_financial_alerts()$$
);

-- Tabla de tareas (manuales, generadas por el agente, o disparadas
-- por una alerta crítica — ver lib/alerts/generate.ts).
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  title text not null,
  description text,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  source text not null default 'manual' check (source in ('manual', 'ai', 'alert')),
  related_alert_id uuid references public.alerts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);

create trigger set_business_insert before insert on public.tasks
  for each row execute function private.handle_business_insert();
create trigger set_business_update before update on public.tasks
  for each row execute function private.handle_business_update();

alter table public.tasks enable row level security;

create policy "org members can read" on public.tasks
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.tasks
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.tasks
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.tasks
  for delete using (private.is_org_admin(organization_id));

create trigger log_audit after insert or update or delete on public.tasks
  for each row execute function private.log_audit();
