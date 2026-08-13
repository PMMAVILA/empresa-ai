-- Buckets privados — el acceso se hace vía signed URLs, no URLs públicas.
insert into storage.buckets (id, name, public) values
  ('documents', 'documents', false),
  ('photos', 'photos', false)
on conflict (id) do nothing;

-- Convención de ruta: {organization_id}/{uuid}-{nombre original}.
-- storage.foldername(name) devuelve el array de carpetas; [1] es la
-- primera, que usamos como organization_id.
create policy "org members can read documents"
  on storage.objects for select to authenticated
  using (bucket_id = 'documents' and private.is_org_member((storage.foldername(name))[1]::uuid));
create policy "org members can upload documents"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and private.is_org_member((storage.foldername(name))[1]::uuid));
create policy "org admins can delete documents"
  on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and private.is_org_admin((storage.foldername(name))[1]::uuid));

create policy "org members can read photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'photos' and private.is_org_member((storage.foldername(name))[1]::uuid));
create policy "org members can upload photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and private.is_org_member((storage.foldername(name))[1]::uuid));
create policy "org admins can delete photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and private.is_org_admin((storage.foldername(name))[1]::uuid));

-- Tablas de metadata (patrón estándar del Paso 5)
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  file_path text not null,
  file_hash text,
  document_type text,
  linked_entity_type text,
  linked_entity_id uuid,
  notes text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  file_path text not null,
  description text,
  linked_entity_type text,
  linked_entity_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

do $$
declare
  t text;
begin
  foreach t in array array['documents', 'photos']
  loop
    execute format(
      'create trigger set_business_insert before insert on public.%I
         for each row execute function private.handle_business_insert()', t);
    execute format(
      'create trigger set_business_update before update on public.%I
         for each row execute function private.handle_business_update()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "org members can read" on public.%I
         for select using (private.is_org_member(organization_id))', t);
    execute format(
      'create policy "org members can insert" on public.%I
         for insert with check (private.is_org_member(organization_id))', t);
    execute format(
      'create policy "org members can update" on public.%I
         for update using (private.is_org_member(organization_id))
         with check (private.is_org_member(organization_id))', t);
    execute format(
      'create policy "org admins can delete" on public.%I
         for delete using (private.is_org_admin(organization_id))', t);
  end loop;
end $$;
