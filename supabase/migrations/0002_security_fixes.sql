-- Mover pgvector fuera del schema public (ya existe el schema extensions
-- en este proyecto, usado por pgcrypto/uuid-ossp/etc.)
alter extension vector set schema extensions;

-- El trigger handle_new_user() solo debe correr vía el trigger de
-- auth.users, no como RPC pública invocable por anon/authenticated.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
