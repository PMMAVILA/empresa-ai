-- Paso 16: Búsqueda semántica (sección 16 de la especificación).
-- Un solo proveedor de embeddings (Gemini gemini-embedding-001, ver
-- lib/ai/embeddings.ts) — mezclar vectores de modelos distintos en la
-- misma columna rompe la comparación por similitud coseno sin ningún
-- error visible, así que NO hay failover acá a diferencia de chat/
-- visión (Sub-pasada 4 / Sub-pasada 9). Dimensión 768 =
-- gemini-embedding-001 con outputDimensionality: 768 (probado
-- empíricamente).

create table public.document_embeddings (
  document_id uuid primary key references public.documents(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  content text not null,
  embedding extensions.vector(768) not null,
  created_at timestamptz not null default now()
);

create table public.photo_embeddings (
  photo_id uuid primary key references public.photos(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  content text not null,
  embedding extensions.vector(768) not null,
  created_at timestamptz not null default now()
);

alter table public.document_embeddings enable row level security;
alter table public.photo_embeddings enable row level security;

create policy "org members can read" on public.document_embeddings
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.document_embeddings
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.document_embeddings
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.document_embeddings
  for delete using (private.is_org_admin(organization_id));

create policy "org members can read" on public.photo_embeddings
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.photo_embeddings
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.photo_embeddings
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.photo_embeddings
  for delete using (private.is_org_admin(organization_id));

-- Búsqueda por similitud coseno. Mismo criterio que create_transaction
-- (Paso 8): sin SECURITY DEFINER, corre con los privilegios del
-- caller, así que RLS de document_embeddings filtra solo lo que ese
-- usuario puede leer aunque alguien pase un org_id ajeno. El operador
-- <=> de pgvector vive en el schema extensions, no en pg_catalog, así
-- que con search_path='' hay que calificarlo explícito con OPERATOR().
create function public.match_documents(
  org_id uuid, query_embedding extensions.vector(768), match_count int default 5
) returns table(document_id uuid, similarity float)
language sql stable set search_path = '' as $$
  select document_id, 1 - (embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.document_embeddings
  where organization_id = org_id
  order by embedding OPERATOR(extensions.<=>) query_embedding
  limit match_count;
$$;

revoke execute on function public.match_documents(uuid, extensions.vector(768), int) from public, anon;
grant execute on function public.match_documents(uuid, extensions.vector(768), int) to authenticated;

create function public.match_photos(
  org_id uuid, query_embedding extensions.vector(768), match_count int default 5
) returns table(photo_id uuid, similarity float)
language sql stable set search_path = '' as $$
  select photo_id, 1 - (embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.photo_embeddings
  where organization_id = org_id
  order by embedding OPERATOR(extensions.<=>) query_embedding
  limit match_count;
$$;

revoke execute on function public.match_photos(uuid, extensions.vector(768), int) from public, anon;
grant execute on function public.match_photos(uuid, extensions.vector(768), int) to authenticated;

-- Índice HNSW: con pocas filas hoy no aporta nada (seq scan es
-- instantáneo) y HNSW pide mantenimiento en cada insert/update. Se
-- puede agregar después con `create index concurrently` sin drama
-- cuando el volumen real lo justifique. NO se crea en esta migración
-- (documentado para referencia futura):
--
-- create index document_embeddings_hnsw_idx on public.document_embeddings
--   using hnsw (embedding extensions.vector_cosine_ops);
-- create index photo_embeddings_hnsw_idx on public.photo_embeddings
--   using hnsw (embedding extensions.vector_cosine_ops);
