-- Esquema de negocio (sección 6-7 del documento). Todas las tablas
-- siguen el patrón del Paso 5: columnas de auditoría autocompletadas
-- por trigger, organization_id inamovible después de creada la fila,
-- RLS con las 4 policies estándar.

create table public.units (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  abbreviation text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  kind text not null check (kind in ('product', 'transaction')),
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  sku text,
  name text not null,
  description text,
  category_id uuid references public.categories(id),
  unit_id uuid references public.units(id),
  price numeric,
  cost numeric,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  email text,
  phone text,
  tax_id text,
  address text,
  notes text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  email text,
  phone text,
  tax_id text,
  address text,
  notes text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  type text not null check (type in ('income', 'expense')),
  customer_id uuid references public.customers(id),
  supplier_id uuid references public.suppliers(id),
  category_id uuid references public.categories(id),
  transaction_date date not null default current_date,
  currency text not null default 'PEN',
  total numeric not null default 0,
  description text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  product_id uuid references public.products(id) on delete restrict,
  description text,
  quantity numeric not null default 1,
  unit_price numeric not null default 0,
  subtotal numeric not null default 0,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  amount numeric not null,
  payment_date date not null default current_date,
  method text,
  notes text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

create table public.inventory (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  product_id uuid not null references public.products(id),
  quantity numeric not null default 0,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid,
  unique (organization_id, product_id)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  product_id uuid not null references public.products(id),
  movement_type text not null check (movement_type in ('in', 'out', 'adjustment')),
  quantity numeric not null,
  reference_transaction_id uuid references public.transactions(id),
  notes text,
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
);

-- Triggers + RLS estándar (patrón del Paso 5) para cada tabla
do $$
declare
  t text;
begin
  foreach t in array array[
    'units', 'categories', 'products', 'customers', 'suppliers',
    'transactions', 'transaction_items', 'payments', 'inventory',
    'inventory_movements'
  ]
  loop
    execute format(
      'create trigger set_business_insert before insert on public.%I
         for each row execute function private.handle_business_insert()', t);
    execute format(
      'create trigger set_business_update before update on public.%I
         for each row execute function private.handle_business_update()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "org members can read" on public.%I
         for select using (private.is_org_member(organization_id))', t);
    execute format(
      'create policy "org members can insert" on public.%I
         for insert with check (private.is_org_member(organization_id))', t);
    execute format(
      'create policy "org members can update" on public.%I
         for update using (private.is_org_member(organization_id))
         with check (private.is_org_member(organization_id))', t);
    execute format(
      'create policy "org admins can delete" on public.%I
         for delete using (private.is_org_admin(organization_id))', t);
  end loop;
end $$;
