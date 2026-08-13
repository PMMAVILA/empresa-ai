-- Conexión de cuentas externas (Google) a nivel de usuario, no de
-- organización — una persona conecta su Gmail una sola vez y lo usa
-- en cualquier organización a la que pertenezca.
create table public.user_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('google')),
  refresh_token text not null,
  scopes text[] not null,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table public.user_integrations enable row level security;

create policy "users manage their own integrations"
  on public.user_integrations for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
