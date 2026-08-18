-- Control maestro — Parte C (pedido del usuario: buscar una persona
-- por nombre o "código único" en vez de tocar un rol entero). El
-- código no existía — se crea acá, segmentado como iniciales de la
-- sede del agente + un correlativo (ej. "SSI-001"), auto-generado.

-- Toma un nombre (de sede u organización), descarta conectores
-- cortos y palabras sin letras, arma las iniciales de hasta 3
-- palabras en mayúscula. "GEN" si no queda nada usable.
create function private.initials_of(txt text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(string_agg(letter, ''), ''), 'GEN')
  from (
    select upper(left(word, 1)) as letter
    from unnest(regexp_split_to_array(trim(coalesce(txt, '')), '\s+')) as word
    where word ~ '[[:alpha:]]'
      and lower(word) not in ('de', 'la', 'el', 'los', 'las', 'y', 'del')
    limit 3
  ) w;
$$;

alter table public.organization_members add column agent_code text;

-- Se asigna una sola vez al crear la membresía — no se recalcula si
-- la sede cambia después (el código, una vez compartido, no debería
-- "saltar" — ej. si ya se usó en un chat de WhatsApp).
create function private.assign_agent_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  prefix text;
  next_num integer;
begin
  if new.agent_code is not null then
    return new;
  end if;

  if new.default_location_id is not null then
    select private.initials_of(l.name) into prefix
      from public.locations l where l.id = new.default_location_id;
    select coalesce(max(substring(agent_code from '\d+$')::integer), 0) + 1 into next_num
      from public.organization_members
      where organization_id = new.organization_id
        and default_location_id = new.default_location_id
        and agent_code is not null;
  else
    select private.initials_of(o.name) into prefix
      from public.organizations o where o.id = new.organization_id;
    select coalesce(max(substring(agent_code from '\d+$')::integer), 0) + 1 into next_num
      from public.organization_members
      where organization_id = new.organization_id
        and default_location_id is null
        and agent_code is not null;
  end if;

  new.agent_code := prefix || '-' || lpad(next_num::text, 3, '0');
  return new;
end;
$$;

create trigger set_agent_code before insert on public.organization_members
  for each row execute function private.assign_agent_code();

-- Backfill de las membresías que ya existían antes de esta migración
-- — misma lógica que el trigger, pero como UPDATE (el trigger es
-- solo before insert).
with grouped as (
  select
    m.id,
    -- initials_of ya devuelve 'GEN' internamente si no encuentra
    -- nada usable — coalesce(initials_of(a), initials_of(b)) nunca
    -- caería a "b" porque "a" jamás es null. El branching explícito
    -- (igual que el trigger de arriba) es necesario acá.
    case
      when m.default_location_id is not null then private.initials_of(l.name)
      else private.initials_of(o.name)
    end as prefix,
    row_number() over (
      partition by m.organization_id, m.default_location_id
      order by m.created_at
    ) as rn
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  left join public.locations l on l.id = m.default_location_id
  where m.agent_code is null
)
update public.organization_members m
set agent_code = grouped.prefix || '-' || lpad(grouped.rn::text, 3, '0')
from grouped
where m.id = grouped.id;

alter table public.organization_members
  add constraint organization_members_agent_code_key unique (organization_id, agent_code);

-- Antes nadie seteaba default_location_id desde ningún lado — la
-- columna existía desde el Paso 27 pero quedaba siempre en null. El
-- formulario "Sumar a alguien que ya tenga cuenta" del Núcleo ahora
-- puede pasar la sede elegida. CREATE OR REPLACE no alcanza acá:
-- agregar un parámetro crea un overload en vez de reemplazar, así que
-- se dropea la firma vieja de 3 argumentos primero.
drop function if exists public.add_organization_member(uuid, text, text);

create function public.add_organization_member(
  org_id uuid, member_email text, member_role text, p_location_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target_user_id uuid;
  new_member_id uuid;
  org_plan text;
  member_count integer;
  member_limit integer;
begin
  if not (private.is_org_admin(org_id) or private.is_platform_admin()) then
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

  insert into public.organization_members (organization_id, user_id, role, default_location_id)
  values (org_id, target_user_id, member_role, p_location_id)
  on conflict (organization_id, user_id) do update set role = excluded.role
  returning id into new_member_id;

  return new_member_id;
end;
$$;

-- drop function borra los grants anteriores junto con la firma vieja
-- — hay que volver a otorgarlos.
revoke execute on function public.add_organization_member(uuid, text, text, uuid) from public, anon;
grant execute on function public.add_organization_member(uuid, text, text, uuid) to authenticated;

-- admin_list_members ahora también trae el código de agente — lo
-- necesita el editor de excepciones por usuario del control maestro.
-- CREATE OR REPLACE no permite cambiar el tipo de retorno (se suma
-- una columna a la tabla devuelta), así que se dropea primero.
drop function if exists public.admin_list_members(uuid);

create function public.admin_list_members(org_id uuid)
returns table (member_id uuid, user_id uuid, email text, full_name text, role text, agent_code text)
language sql security definer set search_path = '' stable as $$
  select m.id, m.user_id, u.email, p.full_name, m.role, m.agent_code
  from public.organization_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = org_id and private.is_platform_admin()
  order by m.created_at asc;
$$;

revoke execute on function public.admin_list_members(uuid) from public, anon;
grant execute on function public.admin_list_members(uuid) to authenticated;
