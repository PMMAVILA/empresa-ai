-- Paso 25 (WhatsApp, sección 28 de la spec). El número de WhatsApp
-- conectado pertenece a un USUARIO de una organización (un miembro
-- del equipo que le escribe a su propio asistente desde el celular),
-- mismo patrón que user_integrations (Sub-pasada 1) para Google —
-- cada persona conecta su propio número, no la organización en
-- abstracto ni un cliente externo anónimo.
create table public.whatsapp_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  wa_id text not null unique,
  phone_number_id text not null,
  created_at timestamptz not null default now(),
  created_by uuid
);

alter table public.whatsapp_connections enable row level security;

create policy "users manage their own whatsapp connection"
  on public.whatsapp_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- El webhook (service role, sin sesión de usuario) busca por wa_id
-- para resolver quién escribió — RLS no aplica con ese cliente, pero
-- la policy de arriba igual protege cualquier acceso normal (browser)
-- a esta tabla, incluida la UI de conexión en /dashboard/integrations.
