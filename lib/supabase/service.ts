import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Paso 25 (WhatsApp): cliente con SUPABASE_SERVICE_ROLE_KEY — bypasea
// la RLS por completo. Se usa SOLO en el webhook de WhatsApp, que no
// tiene cookies ni sesión de usuario (no hay con qué armar el cliente
// normal de lib/supabase/server.ts). La identidad real se valida ANTES
// de tocar cualquier dato: se busca el número que escribe (`wa_id`) en
// `whatsapp_connections` — recién con ese `user_id`/`organization_id`
// confirmado se sigue, mismo nivel de confianza que una sesión válida.
//
// NUNCA importar esto desde código que corre en el navegador ni desde
// nada que reciba organization_id/user_id directo del cliente sin
// validar — al no tener RLS, cualquier bug acá es un bug de seguridad
// real, no un error de permisos que la base atrapa sola.
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY — necesarias para el webhook de WhatsApp."
    );
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
