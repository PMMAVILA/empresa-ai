-- Paso 24 (Comunidad empresarial, secciones 25-27 de la spec).
-- Espacio TOTALMENTE separado del entorno privado de cada empresa —
-- a propósito, sin organization_id en ninguna de estas dos tablas y
-- sin ninguna referencia a tablas de negocio (suppliers/customers/
-- transactions/etc.). Un post es texto libre que la persona escribe a
-- mano: el consentimiento de compartir es literal, nunca se arma
-- automáticamente con datos reales de la organización. Así se cumple
-- "nunca revelar datos privados sin consentimiento" por construcción,
-- no solo por policy.

-- author_name es un snapshot al momento de publicar, no un join en
-- vivo a profiles: profiles hoy solo es visible entre compañeros de
-- una misma organización (0004_profile_org_visibility.sql) — abrir
-- esa tabla a "cualquier autenticado" para mostrar nombres acá
-- tocaría una policy de privacidad existente sin necesidad real.
create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in (
    'comercio', 'restaurantes', 'servicios', 'construccion',
    'tecnologia', 'salud', 'agro', 'otro'
  )),
  type text not null check (type in ('question', 'recommendation', 'experience')),
  title text not null,
  body text not null,
  author_name text not null,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.community_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  body text not null,
  author_name text not null,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

-- Primer trigger de inserción distinto al estándar del Paso 5: además
-- de created_by/updated_by/timestamps, captura author_name leyendo
-- profiles del usuario actual. security definer (como el resto de
-- private.*) para poder leer profiles sin abrir su RLS a nadie más.
create function private.handle_community_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := auth.uid();
  new.updated_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  select coalesce(full_name, email, 'Usuario') into new.author_name
    from public.profiles where id = auth.uid();
  return new;
end;
$$;

-- Update: solo lo que corresponde a un post/reply de foro — sin la
-- protección de organization_id (no aplica, no hay columna) y sin
-- volver a calcular author_name (el nombre queda fijo al momento de
-- publicar, igual que un post de foro cualquiera).
create function private.handle_community_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.author_name := old.author_name;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_community_insert before insert on public.community_posts
  for each row execute function private.handle_community_insert();
create trigger set_community_update before update on public.community_posts
  for each row execute function private.handle_community_update();

create trigger set_community_insert before insert on public.community_replies
  for each row execute function private.handle_community_insert();
create trigger set_community_update before update on public.community_replies
  for each row execute function private.handle_community_update();

alter table public.community_posts enable row level security;
alter table public.community_replies enable row level security;

-- Primera tabla del proyecto con lectura abierta a cualquier usuario
-- autenticado (no limitada a una organización) — intencional, es
-- justamente el punto de la comunidad. Escritura solo de lo propio.
create policy "any authenticated user can read posts" on public.community_posts
  for select to authenticated using (true);
create policy "authenticated users can create posts" on public.community_posts
  for insert to authenticated with check (auth.uid() = created_by);
create policy "authors can update their posts" on public.community_posts
  for update to authenticated using (auth.uid() = created_by)
  with check (auth.uid() = created_by);
create policy "authors can delete their posts" on public.community_posts
  for delete to authenticated using (auth.uid() = created_by);

create policy "any authenticated user can read replies" on public.community_replies
  for select to authenticated using (true);
create policy "authenticated users can create replies" on public.community_replies
  for insert to authenticated with check (auth.uid() = created_by);
create policy "authors can update their replies" on public.community_replies
  for update to authenticated using (auth.uid() = created_by)
  with check (auth.uid() = created_by);
create policy "authors can delete their replies" on public.community_replies
  for delete to authenticated using (auth.uid() = created_by);

-- Sin auditoría automática (private.log_audit): esa tabla es para
-- trazabilidad de negocio dentro de una organización, no aplica a
-- posts de un foro sin organization_id.
