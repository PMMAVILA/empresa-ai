-- /dashboard necesita mostrarle a la propia persona "tu negocio 'X'
-- está pendiente de aprobación" — pero la organización todavía no es
-- visible para ella vía RLS normal (organizations exige ser miembro,
-- y todavía no lo es). Función controlada, mismo criterio que
-- list_pending_owner_requests pero para uno mismo en vez de para el
-- control maestro.
create function public.my_pending_owner_requests()
returns table (request_id uuid, organization_id uuid, org_name text, created_at timestamptz)
language sql security definer set search_path = '' stable as $$
  select r.id, r.organization_id, o.name, r.created_at
  from public.pending_owner_requests r
  join public.organizations o on o.id = r.organization_id
  where r.user_id = auth.uid() and r.status = 'pending'
  order by r.created_at desc;
$$;

revoke execute on function public.my_pending_owner_requests() from public, anon;
grant execute on function public.my_pending_owner_requests() to authenticated;
