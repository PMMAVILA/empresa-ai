-- La migración 0035 tenía un bug real en el backfill: initials_of ya
-- devuelve 'GEN' internamente cuando no encuentra nada usable, así
-- que coalesce(initials_of(sede), initials_of(org)) nunca caía al
-- nombre de la organización — el primer argumento nunca es null. Con
-- esto todos los miembros sin sede quedaron "GEN-001" en vez de las
-- iniciales reales de su organización. Recalcula con el mismo
-- branching explícito que ya usa el trigger (correcto desde el
-- vamos, solo el backfill estaba mal). El archivo 0035 ya quedó
-- corregido para instalaciones nuevas — esta migración solo repara
-- los datos que ya se habían generado mal en esta base.
with grouped as (
  select
    m.id,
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
)
update public.organization_members m
set agent_code = grouped.prefix || '-' || lpad(grouped.rn::text, 3, '0')
from grouped
where m.id = grouped.id;
