-- Pedido del usuario tras el error real "Database error deleting
-- user": revisar TODOS los procesos que borran o reemplazan datos,
-- no solo el que falló. Auditoría completa de foreign keys en
-- delete_rule 'NO ACTION'/'RESTRICT' en todo el schema public.
--
-- Causa real encontrada (reproducida en vivo): audit_logs.user_id
-- referencia profiles(id) con NO ACTION. Al borrar un usuario,
-- auth.users cascadea a profiles (CASCADE), pero cualquier persona
-- que alguna vez disparó una acción auditada (básicamente cualquiera
-- que usó la app — cada INSERT/UPDATE/DELETE en una tabla de negocio
-- queda auditado) tiene filas en audit_logs con su user_id. Postgres
-- no deja borrar la fila de profiles mientras algo la siga
-- referenciando con NO ACTION — de ahí el "Database error deleting
-- user" de GoTrue (un error genérico que tapa el verdadero). Un
-- usuario de prueba recién creado, sin auditoría propia, nunca
-- reproducía el problema — solo cuentas reales, con uso real, lo
-- disparaban.
alter table public.audit_logs
  drop constraint audit_logs_user_id_profiles_fkey,
  add constraint audit_logs_user_id_profiles_fkey
    foreign key (user_id) references public.profiles(id) on delete set null;

-- organization_members.user_id ya tenía CASCADE hacia auth.users
-- directo (0003) — este segundo FK hacia profiles (mismo valor, NO
-- ACTION) era redundante y, en teoría, quedaba resuelto por el orden
-- de cascada dentro de la misma transacción, pero es un supuesto
-- frágil para dejar sin corregir. Se alinea a CASCADE también.
alter table public.organization_members
  drop constraint organization_members_user_id_profiles_fkey,
  add constraint organization_members_user_id_profiles_fkey
    foreign key (user_id) references public.profiles(id) on delete cascade;

-- Bug latente encontrado en la misma auditoría (no relacionado al
-- reporte del usuario, pero mismo tipo de problema): la limpieza
-- automática de alertas resueltas (lib/alerts/generate.ts) no
-- chequea el resultado de su propio delete — con esta FK en NO
-- ACTION, una alerta con una tarea vinculada (tasks.related_alert_id)
-- nunca se borraba, y como el error se descartaba en silencio, la
-- alerta quedaba "activa" para siempre sin que nada lo avisara. Pasa
-- a SET NULL: la tarea conserva su historial, solo pierde el vínculo
-- a una alerta que ya se resolvió.
alter table public.tasks
  drop constraint tasks_related_alert_id_fkey,
  add constraint tasks_related_alert_id_fkey
    foreign key (related_alert_id) references public.alerts(id) on delete set null;
