-- Bloque B: campañas medibles.
--
-- Lo que hace que sean medibles no está acá sino en 0044a:
-- transaction_item_adjustments guarda el descuento como fila con su
-- campaign_id. Esta migración define qué es una campaña y con qué
-- códigos entra; la atribución ya tiene dónde vivir.
--
-- Las tres cosas que se pidieron y no se pueden expresar con columnas
-- sueltas van como tablas de unión: sedes y productos alcanzados. Sin
-- filas = sin restricción (todas las sedes, todos los productos), que
-- es el caso más común y no cuesta nada.

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,

  -- percent: value es fracción (0.10 = 10%)
  -- fixed_amount: value es dinero por unidad
  -- fixed_price: value es el precio unitario final
  kind text not null check (kind in ('percent', 'fixed_amount', 'fixed_price')),
  value numeric not null check (value >= 0),

  -- Vigencia. Ambas nulas = permanente, que es lo que se pidió para
  -- las promociones de siempre.
  starts_on date,
  ends_on date,

  -- Días de la semana en los que aplica, ISO (1 = lunes … 7 = domingo).
  -- Null = todos los días. Es el "martes de 2x1".
  weekdays smallint[] check (
    weekdays is null or (
      array_length(weekdays, 1) between 1 and 7
      and weekdays <@ array[1,2,3,4,5,6,7]::smallint[]
    )
  ),

  -- Compra mínima para que aplique, si la hay.
  min_amount numeric check (min_amount is null or min_amount >= 0),

  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,

  constraint vigencia_coherente check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- Sin filas = aplica en todas las sedes.
create table if not exists public.campaign_locations (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  primary key (campaign_id, location_id)
);

-- Sin filas = aplica a todo el catálogo.
create table if not exists public.campaign_products (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  primary key (campaign_id, product_id)
);

-- Los códigos van en tabla aparte porque una campaña tiene varios: el
-- de referido que reparte un cliente y el de cada encargado de tienda.
-- El de manager arranca del agent_code que ya tiene cada miembro.
create table if not exists public.campaign_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  code text not null,
  kind text not null default 'general' check (kind in ('general', 'referral', 'manager')),
  -- Quién es dueño del código, cuando corresponde: el encargado de la
  -- tienda o el cliente que refiere.
  member_user_id uuid references auth.users(id) on delete set null,
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- Un código no puede repetirse dentro del negocio: si dos campañas
-- comparten código no hay forma de saber cuál aplicar.
create unique index if not exists campaign_codes_unicos
  on public.campaign_codes (organization_id, upper(code));

create index if not exists campaigns_org_activas
  on public.campaigns (organization_id, active);

-- Ahora que campaigns existe, el ajuste puede apuntar de verdad. Se
-- deja on delete set null: borrar una campaña no debe borrar la
-- historia de lo que ya se vendió con ella.
alter table public.transaction_item_adjustments
  drop constraint if exists tia_campaign_fk;
alter table public.transaction_item_adjustments
  add constraint tia_campaign_fk
  foreign key (campaign_id) references public.campaigns(id) on delete set null;

-- ── RLS, patrón de cuatro policies del proyecto ──────────────────
alter table public.campaigns enable row level security;
alter table public.campaign_locations enable row level security;
alter table public.campaign_products enable row level security;
alter table public.campaign_codes enable row level security;

create policy "org members read campaigns" on public.campaigns
  for select using (private.is_org_member(organization_id));
create policy "org members insert campaigns" on public.campaigns
  for insert with check (private.is_org_member(organization_id));
create policy "org members update campaigns" on public.campaigns
  for update using (private.is_org_member(organization_id));
create policy "org members delete campaigns" on public.campaigns
  for delete using (private.is_org_member(organization_id));

create policy "org members read campaign codes" on public.campaign_codes
  for select using (private.is_org_member(organization_id));
create policy "org members insert campaign codes" on public.campaign_codes
  for insert with check (private.is_org_member(organization_id));
create policy "org members update campaign codes" on public.campaign_codes
  for update using (private.is_org_member(organization_id));
create policy "org members delete campaign codes" on public.campaign_codes
  for delete using (private.is_org_member(organization_id));

-- Las tablas de unión no llevan organization_id: se protegen por la
-- campaña de la que cuelgan, para no tener dos fuentes de verdad sobre
-- a qué negocio pertenecen.
create policy "read campaign locations" on public.campaign_locations
  for select using (exists (
    select 1 from public.campaigns c
    where c.id = campaign_id and private.is_org_member(c.organization_id)));
create policy "write campaign locations" on public.campaign_locations
  for all using (exists (
    select 1 from public.campaigns c
    where c.id = campaign_id and private.is_org_member(c.organization_id)))
  with check (exists (
    select 1 from public.campaigns c
    where c.id = campaign_id and private.is_org_member(c.organization_id)));

create policy "read campaign products" on public.campaign_products
  for select using (exists (
    select 1 from public.campaigns c
    where c.id = campaign_id and private.is_org_member(c.organization_id)));
create policy "write campaign products" on public.campaign_products
  for all using (exists (
    select 1 from public.campaigns c
    where c.id = campaign_id and private.is_org_member(c.organization_id)))
  with check (exists (
    select 1 from public.campaigns c
    where c.id = campaign_id and private.is_org_member(c.organization_id)));

-- Mismos triggers que el resto de las tablas de negocio: sellan
-- created_by/updated_by y las marcas de tiempo.
create trigger campaigns_insert before insert on public.campaigns
  for each row execute function private.handle_business_insert();
create trigger campaigns_update before update on public.campaigns
  for each row execute function private.handle_business_update();
