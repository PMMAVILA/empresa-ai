-- Paso 24 (seguimiento): imágenes en publicaciones de la comunidad,
-- tipo carrusel (varias por post). Mismo criterio de separación total
-- que 0022_community.sql: sin organization_id, sin referencia a
-- tablas de negocio.

-- Bucket público — igual que signature-images (Sub-pasada 5): el
-- contenido de comunidad es visible para cualquiera, así que la
-- imagen tiene que poder mostrarse sin signed URL. Carpeteo por
-- auth.uid() (quien sube), mismo patrón que signature-images.
insert into storage.buckets (id, name, public) values
  ('community-images', 'community-images', true)
on conflict (id) do nothing;

create policy "users can upload own community images"
on storage.objects for insert
with check (
  bucket_id = 'community-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "users can delete own community images"
on storage.objects for delete
using (
  bucket_id = 'community-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create table public.community_post_images (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  image_path text not null,
  position integer not null default 0,
  created_at timestamptz,
  created_by uuid
);

create function private.handle_community_image_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

create trigger set_community_image_insert before insert on public.community_post_images
  for each row execute function private.handle_community_image_insert();

alter table public.community_post_images enable row level security;

create policy "any authenticated user can read post images" on public.community_post_images
  for select to authenticated using (true);
create policy "authenticated users can add post images" on public.community_post_images
  for insert to authenticated with check (auth.uid() = created_by);
create policy "authors can delete their post images" on public.community_post_images
  for delete to authenticated using (auth.uid() = created_by);
