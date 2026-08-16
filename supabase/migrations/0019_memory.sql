-- Paso 22: Sistema de memoria (sección 29 de la especificación).
-- Memoria empresarial ya existe (tablas de negocio). Acá van
-- preferencias y conversación — a diferencia de casi todo el resto
-- del proyecto (scoped solo a organization_id), estas dos van scoped
-- a (user_id, organization_id): "nunca mezclar memoria privada de un
-- usuario con otro" (regla explícita de la spec). Memoria de
-- habilidades queda pendiente (depende de `skills`, Paso 9/21).

create table public.user_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  default_report_period text check (default_report_period in ('daily','weekly','monthly','quarterly','annual','custom')),
  alert_expense_threshold numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, organization_id)
);

alter table public.user_preferences enable row level security;

create policy "user can manage own preferences"
  on public.user_preferences for all
  using (auth.uid() = user_id and private.is_org_member(organization_id))
  with check (auth.uid() = user_id and private.is_org_member(organization_id));

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  table_data jsonb,
  created_at timestamptz not null default now()
);

alter table public.chat_messages enable row level security;

create policy "user can read own messages"
  on public.chat_messages for select
  using (auth.uid() = user_id and private.is_org_member(organization_id));
create policy "user can insert own messages"
  on public.chat_messages for insert
  with check (auth.uid() = user_id and private.is_org_member(organization_id));
