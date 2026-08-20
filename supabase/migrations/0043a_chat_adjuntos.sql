-- Imágenes y fuentes en las respuestas del asistente (fase 1.4).
--
-- El problema a resolver: el bucket `photos` es privado y se sirve con
-- URLs firmadas de 300 segundos. Guardar la URL en el historial daría
-- imágenes rotas a los cinco minutos.
--
-- La solución es guardar la RUTA del archivo, no la URL, y firmarla en
-- el momento de dibujar el mensaje. La firma la puede hacer el propio
-- navegador: tiene la sesión del usuario y la policy de storage exige
-- ser miembro de la organización dueña de la carpeta, así que el
-- permiso se sigue verificando igual. Una ruta no es un secreto — sin
-- sesión válida no abre nada.
--
-- Mismo criterio que `table_data`, que ya guarda las tablas que el
-- asistente devuelve.
alter table public.chat_messages
  add column if not exists attachments jsonb;

comment on column public.chat_messages.attachments is
  'Adjuntos e imágenes de la respuesta: [{kind, path, description}]. Se guarda la ruta, nunca una URL firmada (expiran a los 300s).';

-- De dónde salió cada respuesta: qué herramientas se ejecutaron y
-- cuántas filas devolvieron. En una herramienta de contabilidad poder
-- auditar el número que te dieron es lo que separa "me sirve" de "no
-- me la creo".
alter table public.chat_messages
  add column if not exists sources jsonb;

comment on column public.chat_messages.sources is
  'Herramientas que respaldan la respuesta: [{tool, label, count}].';
