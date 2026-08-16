-- Migración retroactiva. Al explorar el código para el Paso 22 se
-- encontró que `profiles.email_signature` se usa activamente
-- (app/dashboard/integrations/actions.ts, page.tsx, lib/ai/tools/email.ts)
-- pero no tenía archivo de migración en el repo. Al revisar el
-- historial real de Supabase (supabase_migrations.schema_migrations)
-- aparecieron 3 migraciones aplicadas en producción el 2026-08-13 que
-- nunca quedaron registradas acá:
--   - profiles_email_signature
--   - signature_images_bucket
--   - pending_email_previews
-- Este archivo documenta esas 3 con el mismo contenido real que ya
-- corre en la base, con guardas "if not exists / on conflict do
-- nothing" para que sea seguro de re-aplicar sin cambiar nada.

alter table public.profiles
  add column if not exists email_signature text;

insert into storage.buckets (id, name, public)
values ('signature-images', 'signature-images', true)
on conflict (id) do nothing;

drop policy if exists "users can upload own signature images" on storage.objects;
create policy "users can upload own signature images"
on storage.objects for insert
with check (
  bucket_id = 'signature-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "users can delete own signature images" on storage.objects;
create policy "users can delete own signature images"
on storage.objects for delete
using (
  bucket_id = 'signature-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create table if not exists public.pending_email_previews (
  user_id uuid primary key references auth.users(id) on delete cascade,
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.pending_email_previews enable row level security;

drop policy if exists "users manage own pending preview" on public.pending_email_previews;
create policy "users manage own pending preview"
on public.pending_email_previews
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
