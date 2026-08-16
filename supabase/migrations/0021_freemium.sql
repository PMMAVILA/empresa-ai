-- Paso 23 (Freemium básico, sección 30 de la spec). Los límites
-- exactos se definen recién en el Paso 28 (medir costos reales) — los
-- números de acá son provisionales y viven en un solo lugar en la app
-- (lib/freemium/limits.ts) más este mirror en SQL para el chequeo de
-- cupo de miembros (mismo criterio que el mirror de alertas del Paso
-- 21: si se ajustan los límites, hay que tocar los dos lugares).

alter table public.organizations
  add column plan text not null default 'free'
    check (plan in ('free', 'pro', 'business'));

-- Hace falta saber cuánto pesa cada archivo para poder descontarlo de
-- usage_counters.storage_bytes al borrar (documents/photos no
-- guardaban el tamaño hasta ahora).
alter table public.documents add column if not exists file_size bigint;
alter table public.photos add column if not exists file_size bigint;

-- Contador de uso mensual por organización. Mismo patrón de tabla de
-- negocio de siempre (triggers + 4 policies) — no hace falta una
-- función SECURITY DEFINER para escribir acá, cualquier miembro de la
-- organización puede insertar/actualizar (no hay UI que exponga esto
-- a edición manual, solo lo tocan las Server Actions vía el RPC de
-- abajo).
create table public.usage_counters (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  period_start date not null,
  ai_messages integer not null default 0,
  ocr_calls integer not null default 0,
  embeddings integer not null default 0,
  storage_bytes bigint not null default 0,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid,
  unique (organization_id, period_start)
);

create trigger set_business_insert before insert on public.usage_counters
  for each row execute function private.handle_business_insert();
create trigger set_business_update before update on public.usage_counters
  for each row execute function private.handle_business_update();

alter table public.usage_counters enable row level security;

create policy "org members can read" on public.usage_counters
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.usage_counters
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.usage_counters
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.usage_counters
  for delete using (private.is_org_admin(organization_id));

-- Auditoría automática (mismo trigger genérico del Paso 9).
create trigger log_audit after insert or update or delete on public.usage_counters
  for each row execute function private.log_audit();

-- Upsert atómico del contador del mes actual. SQL plano, sin
-- SECURITY DEFINER (respeta la RLS de quien llama) — mismo criterio
-- que create_transaction (Paso 7b): la app nunca necesita un permiso
-- mayor al del usuario autenticado para esto.
create function public.increment_usage_counter(
  org_id uuid,
  kind text,
  amount bigint default 1
) returns public.usage_counters
language plpgsql set search_path = '' as $$
declare
  result public.usage_counters;
  month_start date := date_trunc('month', now())::date;
begin
  if kind not in ('ai_message', 'ocr_call', 'embedding', 'storage_bytes') then
    raise exception 'invalid usage kind: %', kind;
  end if;

  insert into public.usage_counters (organization_id, period_start, ai_messages, ocr_calls, embeddings, storage_bytes)
  values (
    org_id, month_start,
    case when kind = 'ai_message' then amount else 0 end,
    case when kind = 'ocr_call' then amount else 0 end,
    case when kind = 'embedding' then amount else 0 end,
    case when kind = 'storage_bytes' then amount else 0 end
  )
  on conflict (organization_id, period_start) do update set
    ai_messages = public.usage_counters.ai_messages + (case when kind = 'ai_message' then amount else 0 end),
    ocr_calls = public.usage_counters.ocr_calls + (case when kind = 'ocr_call' then amount else 0 end),
    embeddings = public.usage_counters.embeddings + (case when kind = 'embedding' then amount else 0 end),
    storage_bytes = public.usage_counters.storage_bytes + (case when kind = 'storage_bytes' then amount else 0 end)
  returning * into result;

  return result;
end;
$$;

revoke execute on function public.increment_usage_counter(uuid, text, bigint) from public, anon;
grant execute on function public.increment_usage_counter(uuid, text, bigint) to authenticated;

-- Cambio de plan: solo owner/admin (mismo criterio que
-- add_organization_member). SQL plano, no SECURITY DEFINER — la RLS
-- de organizations ya solo permite SELECT al cliente, así que hace
-- falta esta función para el UPDATE controlado.
create function public.update_organization_plan(org_id uuid, new_plan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_org_admin(org_id) then
    raise exception 'not authorized';
  end if;

  if new_plan not in ('free', 'pro', 'business') then
    raise exception 'invalid plan';
  end if;

  update public.organizations set plan = new_plan where id = org_id;
end;
$$;

revoke execute on function public.update_organization_plan(uuid, text) from public, anon;
grant execute on function public.update_organization_plan(uuid, text) to authenticated;

-- Cupo de miembros por plan. Mismos números que
-- lib/freemium/limits.ts (PLAN_LIMITS.<plan>.members) — mantener
-- sincronizados si se ajustan.
create or replace function public.add_organization_member(org_id uuid, member_email text, member_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_user_id uuid;
  new_member_id uuid;
  org_plan text;
  member_count integer;
  member_limit integer;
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

  select plan into org_plan from public.organizations where id = org_id;
  member_limit := case org_plan when 'free' then 3 when 'pro' then 10 else null end;

  if member_limit is not null then
    select count(*) into member_count from public.organization_members where organization_id = org_id;
    if member_count >= member_limit and not exists (
      select 1 from public.organization_members where organization_id = org_id and user_id = target_user_id
    ) then
      raise exception 'plan member limit reached (%): upgrade to add more members', org_plan;
    end if;
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (org_id, target_user_id, member_role)
  on conflict (organization_id, user_id) do update set role = excluded.role
  returning id into new_member_id;

  return new_member_id;
end;
$$;
