-- Paso 27 (piloto real: Amaranta Perfumería, 2 sedes con stock
-- separado). location_id se agrega SIEMPRE nullable en las tablas
-- existentes — las organizaciones que ya existen (sin sedes) siguen
-- funcionando exactamente igual, location_id queda en null ahí.

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  address text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create trigger set_business_insert before insert on public.locations
  for each row execute function private.handle_business_insert();
create trigger set_business_update before update on public.locations
  for each row execute function private.handle_business_update();

alter table public.locations enable row level security;

create policy "org members can read" on public.locations
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.locations
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.locations
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.locations
  for delete using (private.is_org_admin(organization_id));

create trigger log_audit after insert or update or delete on public.locations
  for each row execute function private.log_audit();

-- inventory: una fila de stock por producto (y por sede, si la
-- organización usa sedes). "nulls not distinct" (Postgres 17) es lo
-- que hace que esto siga funcionando igual que antes para las
-- organizaciones sin sedes: ahí location_id siempre es null, y el
-- constraint sigue garantizando una sola fila por producto.
alter table public.inventory add column location_id uuid references public.locations(id);
alter table public.inventory drop constraint inventory_organization_id_product_id_key;
alter table public.inventory
  add constraint inventory_organization_id_product_id_location_id_key
  unique nulls not distinct (organization_id, product_id, location_id);

alter table public.inventory_movements add column location_id uuid references public.locations(id);

-- Mismo cuerpo que antes, upsert ahora incluye location_id en el
-- conflict target — así el stock se agrega por sede cuando corresponde
-- y sigue agregando a nivel organización cuando no.
create or replace function private.apply_inventory_movement() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.inventory (organization_id, product_id, location_id, quantity)
  values (
    new.organization_id, new.product_id, new.location_id,
    case when new.movement_type = 'out' then -new.quantity else new.quantity end
  )
  on conflict (organization_id, product_id, location_id) do update set
    quantity = case new.movement_type
      when 'adjustment' then excluded.quantity
      else public.inventory.quantity + excluded.quantity
    end;
  return new;
end;
$$;

-- transactions: dimensión de reporte ("qué sede vendió esto") — no
-- toca inventario, ventas e inventario siguen desacoplados como ya
-- estaban.
alter table public.transactions add column location_id uuid references public.locations(id);

create or replace function public.create_transaction(
  org_id uuid, p_type text, p_customer_id uuid, p_supplier_id uuid,
  p_transaction_date date, p_description text, p_items jsonb,
  p_location_id uuid default null
) returns uuid
language plpgsql set search_path = '' as $$
declare
  new_tx_id uuid;
  computed_total numeric := 0;
  item jsonb;
begin
  insert into public.transactions
    (organization_id, type, customer_id, supplier_id, transaction_date, description, total, location_id)
  values (org_id, p_type, p_customer_id, p_supplier_id, p_transaction_date, p_description, 0, p_location_id)
  returning id into new_tx_id;

  for item in select * from jsonb_array_elements(p_items) loop
    insert into public.transaction_items
      (organization_id, transaction_id, product_id, description, quantity, unit_price, subtotal)
    values (
      org_id, new_tx_id, nullif(item->>'product_id','')::uuid, item->>'description',
      (item->>'quantity')::numeric, (item->>'unit_price')::numeric,
      (item->>'quantity')::numeric * (item->>'unit_price')::numeric
    );
    computed_total := computed_total + (item->>'quantity')::numeric * (item->>'unit_price')::numeric;
  end loop;

  update public.transactions set total = computed_total where id = new_tx_id;
  return new_tx_id;
end;
$$;

-- organization_members: sede "de base" de la persona — pura
-- conveniencia para pre-completar selectores en la UI, no restringe
-- acceso (no se toca RLS: los permisos siguen siendo por rol, no por
-- sede).
alter table public.organization_members add column default_location_id uuid references public.locations(id);
