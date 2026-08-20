-- Quedaban TRES versiones de create_transaction conviviendo: la
-- original (7 argumentos), la que sumó location_id en el Paso 27 (8), y
-- la de 0044b con descuentos e impuestos (14, casi todos con default).
--
-- Eso no era sólo desprolijo. Con 8 argumentos —que es exactamente como
-- la llama lib/ai/tools/transactions.ts— Postgres elegía la del Paso 27
-- por coincidencia exacta, así que el cálculo de IGV y descuentos nunca
-- se habría ejecutado desde la aplicación, en silencio. Y con 7
-- argumentos fallaba por ambigüedad.
drop function if exists public.create_transaction(uuid, text, uuid, uuid, date, text, jsonb);
drop function if exists public.create_transaction(uuid, text, uuid, uuid, date, text, jsonb, uuid);
