-- Bloque A: que la venta sea una venta.
--
-- Hasta acá una transacción era fecha + total + líneas de cantidad ×
-- precio. No existía descuento ni impuesto en NINGUNA parte del
-- esquema, así que no se podía vender de verdad en Perú (sin IGV no
-- hay boleta) ni medir una promoción.
--
-- La decisión de fondo, tomada mirando cómo lo modelan Medusa, Odoo y
-- ERPNext: EL DESCUENTO ES UNA FILA, NO UNA COLUMNA. Una fila que
-- apunta a la campaña que lo causó convierte "cuánto me costó esta
-- promoción y cuánto me trajo" en una consulta; una columna con un
-- número pierde esa respuesta para siempre, y no se puede recuperar
-- después porque los descuentos ya aplicados no sabrían de dónde
-- salieron.
--
-- El impuesto SÍ va en columnas, y no es incoherente: un descuento
-- necesita atribución (¿qué campaña?), un impuesto no — es una tasa
-- aplicada. Guardar el IGV como filas sería ceremonia sin uso.

-- ── Cabecera de la venta ─────────────────────────────────────────
alter table public.transactions
  -- Totales desglosados. `total` ya existía y sigue siendo lo que se
  -- cobra; los otros tres son lo que lo compone.
  add column if not exists subtotal numeric not null default 0,
  add column if not exists discount_total numeric not null default 0,
  add column if not exists tax_total numeric not null default 0,
  -- En el mostrador peruano el precio se canta con IGV adentro, pero
  -- la boleta lo desglosa. Sin esto el sistema no sabe cuál de las dos
  -- cosas es el unit_price que se cargó.
  add column if not exists is_tax_inclusive boolean not null default true,
  add column if not exists payment_method text,
  -- Quién la hizo. Con esto "cuánto vendió cada quien" es una consulta
  -- desde el día uno.
  add column if not exists sold_by uuid references auth.users(id),
  add column if not exists document_type text
    check (document_type is null or document_type in ('boleta', 'factura', 'nota_venta', 'ticket')),
  add column if not exists document_series text,
  add column if not exists document_number bigint;

-- La numeración no puede repetirse dentro de una serie. Va como
-- restricción de base y no como chequeo de la aplicación porque si
-- alguna vez esto se emite ante SUNAT, un correlativo duplicado es un
-- problema tributario, no un bug de pantalla.
create unique index if not exists transactions_serie_correlativo_unico
  on public.transactions (organization_id, document_series, document_number)
  where document_series is not null and document_number is not null;

comment on column public.transactions.is_tax_inclusive is
  'true = unit_price ya trae el IGV adentro (precio de mostrador). false = se le suma.';

-- ── Líneas ───────────────────────────────────────────────────────
alter table public.transaction_items
  -- Suma de los ajustes de esta línea. Denormalizado a propósito: el
  -- detalle con atribución vive en transaction_item_adjustments, esto
  -- es para no tener que agregar en cada lectura.
  add column if not exists discount_amount numeric not null default 0,
  add column if not exists tax_type text not null default 'gravado'
    check (tax_type in ('gravado', 'exonerado', 'inafecto')),
  add column if not exists tax_rate numeric not null default 0,
  add column if not exists tax_amount numeric not null default 0;

-- ── Ajustes con atribución ───────────────────────────────────────
create table if not exists public.transaction_item_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  transaction_item_id uuid not null references public.transaction_items(id) on delete cascade,
  -- Nullable: un descuento puede ser manual ("le hice un precio"), y
  -- eso también hay que poder medirlo aparte de las campañas.
  campaign_id uuid,
  code_used text,
  kind text not null default 'manual' check (kind in ('campaign', 'manual')),
  amount numeric not null check (amount >= 0),
  created_at timestamptz not null default now(),
  created_by uuid
);

create index if not exists tia_item on public.transaction_item_adjustments (transaction_item_id);
create index if not exists tia_campaign on public.transaction_item_adjustments (organization_id, campaign_id);

alter table public.transaction_item_adjustments enable row level security;

create policy "org members can read adjustments"
  on public.transaction_item_adjustments for select
  using (private.is_org_member(organization_id));

create policy "org members can insert adjustments"
  on public.transaction_item_adjustments for insert
  with check (private.is_org_member(organization_id));

create policy "org members can update adjustments"
  on public.transaction_item_adjustments for update
  using (private.is_org_member(organization_id));

create policy "org members can delete adjustments"
  on public.transaction_item_adjustments for delete
  using (private.is_org_member(organization_id));
