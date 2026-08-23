-- Bug real encontrado por el usuario (Control maestro Parte C, código
-- de agente): el trigger original (migración 0035) calculaba el
-- próximo número con "max(agent_code EXISTENTE) + 1" — si se borraba
-- la fila con el número más alto (persona que se va, cuenta
-- eliminada), el siguiente alta recalculaba sobre lo que quedaba y
-- podía repetir un código ya usado por otra persona real. Un código
-- de agente compartido afuera (WhatsApp/Telegram, insignia impresa)
-- pasaría a referirse ambiguamente a dos personas distintas —
-- pérdida real de trazabilidad, no solo cosmético.
--
-- Fix: un contador propio que solo avanza, nunca lee las filas vivas
-- de organization_members. location_id usa un sentinel fijo (en vez
-- de null) porque una primary key compuesta no admite columnas null.
create table private.agent_code_counters (
  organization_id uuid not null,
  location_id uuid not null default '00000000-0000-0000-0000-000000000000',
  next_number integer not null default 1,
  primary key (organization_id, location_id)
);

-- Semilla: el mayor número visto por cada organización+sede, tanto en
-- las filas vivas de organization_members como en audit_logs (cubre
-- códigos de gente que ya se fue, para que el contador arranque por
-- encima de cualquier cosa ya usada alguna vez, no solo lo que queda
-- hoy).
insert into private.agent_code_counters (organization_id, location_id, next_number)
select
  organization_id,
  coalesce(location_id, '00000000-0000-0000-0000-000000000000'),
  max(max_num) + 1
from (
  select organization_id, default_location_id as location_id,
    max(substring(agent_code from '\d+$')::integer) as max_num
  from public.organization_members
  where agent_code is not null
  group by 1, 2

  union all

  select organization_id,
    nullif(coalesce(old_data->>'default_location_id', new_data->>'default_location_id'), '')::uuid as location_id,
    max(substring(coalesce(old_data->>'agent_code', new_data->>'agent_code') from '\d+$')::integer) as max_num
  from public.audit_logs
  where entity_type = 'organization_members'
    and coalesce(old_data->>'agent_code', new_data->>'agent_code') is not null
  group by 1, 2
) seen
group by 1, 2;

create or replace function private.assign_agent_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  prefix text;
  next_num integer;
  loc_key uuid := coalesce(new.default_location_id, '00000000-0000-0000-0000-000000000000');
begin
  if new.agent_code is not null then
    return new;
  end if;

  if new.default_location_id is not null then
    select private.initials_of(l.name) into prefix
      from public.locations l where l.id = new.default_location_id;
  else
    select private.initials_of(o.name) into prefix
      from public.organizations o where o.id = new.organization_id;
  end if;

  insert into private.agent_code_counters (organization_id, location_id, next_number)
  values (new.organization_id, loc_key, 2)
  on conflict (organization_id, location_id)
  do update set next_number = private.agent_code_counters.next_number + 1
  returning next_number - 1 into next_num;

  new.agent_code := prefix || '-' || lpad(next_num::text, 3, '0');
  return new;
end;
$$;
