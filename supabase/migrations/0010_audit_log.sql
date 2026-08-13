create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  user_id uuid,
  entity_type text not null,
  entity_id uuid,
  action text not null check (action in
    ('CREATE','UPDATE','DELETE','RESTORE','IMPORT','AI_CREATE','AI_UPDATE','AI_DELETE')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

-- profiles.id espeja a auth.users.id (trigger del Paso 3) — esta FK
-- le permite a PostgREST anidar profiles(...) al listar audit_logs
-- (mismo motivo que la FK de organization_members del Paso 4).
alter table public.audit_logs
  add constraint audit_logs_user_id_profiles_fkey
  foreign key (user_id) references public.profiles(id);

alter table public.audit_logs enable row level security;

-- Solo lectura para el cliente. Nada de INSERT/UPDATE/DELETE — si el
-- cliente pudiera escribir acá directo, el log dejaría de ser
-- confiable. Solo el trigger (security definer) escribe.
create policy "org members can read audit logs"
  on public.audit_logs for select
  using (private.is_org_member(organization_id));

create function private.log_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_org_id uuid;
  v_entity_id uuid;
begin
  if tg_table_name = 'organizations' then
    v_org_id := coalesce(new.id, old.id);
  elsif tg_op = 'DELETE' then
    v_org_id := old.organization_id;
  else
    v_org_id := new.organization_id;
  end if;

  v_entity_id := coalesce(new.id, old.id);

  insert into public.audit_logs (organization_id, user_id, entity_type, entity_id, action, old_data, new_data)
  values (
    v_org_id, auth.uid(), tg_table_name, v_entity_id,
    case tg_op when 'INSERT' then 'CREATE' else tg_op end,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end
  );

  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'organizations', 'organization_members',
    'units', 'categories', 'products', 'customers', 'suppliers',
    'transactions', 'transaction_items', 'payments', 'inventory',
    'inventory_movements', 'documents', 'photos'
  ]
  loop
    execute format(
      'create trigger log_audit after insert or update or delete on public.%I
         for each row execute function private.log_audit()', t);
  end loop;
end $$;
