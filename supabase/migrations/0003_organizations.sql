-- Modelo multiempresa (sección 4-5)
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','manager','accountant','employee','viewer')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;

-- Funciones internas para RLS. Viven en el schema "private" (no
-- expuesto por PostgREST) para que no queden invocables vía
-- /rest/v1/rpc/... — solo se usan dentro de policies y de las
-- funciones RPC controladas de abajo.
create schema if not exists private;

create function private.is_org_member(org_id uuid) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.organization_members
    where organization_id = org_id and user_id = auth.uid());
$$;

create function private.is_org_admin(org_id uuid) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from public.organization_members
    where organization_id = org_id and user_id = auth.uid()
    and role in ('owner','admin'));
$$;

-- Solo SELECT para el cliente — creación y alta de miembros pasan
-- exclusivamente por las funciones controladas de abajo.
create policy "Members can view their organizations"
  on public.organizations for select
  using (private.is_org_member(id));

create policy "Members can view members of their organizations"
  on public.organization_members for select
  using (private.is_org_member(organization_id));

-- Crea una organización y la membresía owner del creador, en una sola
-- transacción.
create function public.create_organization(org_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_org_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.organizations (name, created_by)
  values (org_name, auth.uid())
  returning id into new_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_org_id, auth.uid(), 'owner');

  return new_org_id;
end;
$$;

revoke execute on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;

-- Alta controlada de miembros: solo owner/admin, y solo si el email
-- ya corresponde a una cuenta existente. Punto de control listo para
-- validar cupo por plan cuando exista el sistema Freemium (Paso 23).
create function public.add_organization_member(org_id uuid, member_email text, member_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_user_id uuid;
  new_member_id uuid;
begin
  if not private.is_org_admin(org_id) then
    raise exception 'not authorized';
  end if;

  if member_role not in ('owner','admin','manager','accountant','employee','viewer') then
    raise exception 'invalid role';
  end if;

  select id into target_user_id from auth.users where email = member_email;
  if target_user_id is null then
    raise exception 'user not found — must already have an account';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, target_user_id, member_role)
  on conflict (organization_id, user_id) do update set role = excluded.role
  returning id into new_member_id;

  return new_member_id;
end;
$$;

revoke execute on function public.add_organization_member(uuid, text, text) from public, anon;
grant execute on function public.add_organization_member(uuid, text, text) to authenticated;
