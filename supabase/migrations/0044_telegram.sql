-- Reemplaza a WhatsApp (Paso 25) como canal de mensajería del
-- asistente. WhatsApp quedó bloqueado por una apelación de cuenta en
-- Meta sin fecha cierta; se evaluó Baileys (librería no oficial vía
-- WhatsApp Web) y se descartó por riesgo real de baneo permanente sin
-- apelación. Telegram Bot API es oficial, gratis y sin límite de
-- mensajes. whatsapp_connections estaba vacía en producción (nunca se
-- llegó a probar en vivo, justo por el bloqueo) — se borra limpio en
-- vez de dejar código/tabla en desuso.
drop table if exists public.whatsapp_connections;

-- Mismo rol que tenía whatsapp_connections: un USUARIO de una
-- organización vincula su propio chat de Telegram (mismo patrón que
-- user_integrations para Google) — no la organización en abstracto.
-- A diferencia de como estaba antes, acá organization_id sí lleva
-- "on delete cascade" explícito: es una fila de vínculo, no de
-- negocio (mismo criterio ya aplicado en la auditoría de FKs de esta
-- sesión — ver README, "revisa todos los procesos que eliminen...").
create table public.telegram_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  chat_id text not null unique,
  created_at timestamptz not null default now(),
  created_by uuid
);

alter table public.telegram_connections enable row level security;

create policy "users manage their own telegram connection"
  on public.telegram_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Telegram no tiene un dato como el "wa_id"/"phone_number_id" de Meta
-- para pegar a mano al vincular — el patrón nativo es un deep-link
-- (https://t.me/<bot>?start=<code>): el usuario toca "Iniciar" en la
-- app de Telegram, y el webhook recibe el código para completar el
-- vínculo. Código corto, de un solo uso, vence en 15 minutos — no es
-- un secreto de largo plazo, solo evita que otro cliquee el link de
-- otra persona en esa ventana.
create table public.telegram_link_codes (
  code text primary key default substr(md5(random()::text), 1, 8),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes'
);

alter table public.telegram_link_codes enable row level security;

create policy "users manage their own link codes"
  on public.telegram_link_codes for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- El webhook (service role, sin sesión de usuario) busca por chat_id
-- (telegram_connections) o por code (telegram_link_codes) — RLS no
-- aplica con ese cliente, pero las policies de arriba igual protegen
-- cualquier acceso normal (browser), incluida la UI de conexión en
-- /dashboard/integrations.
