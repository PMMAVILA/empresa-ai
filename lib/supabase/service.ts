import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Paso 25 (WhatsApp): cliente con SUPABASE_SERVICE_ROLE_KEY — bypasea
// la RLS por completo. Originalmente solo para el webhook de WhatsApp
// (sin cookies ni sesión de usuario, no hay con qué armar el cliente
// normal de lib/supabase/server.ts); Control maestro Parte B lo suma
// también para las acciones de gestión de usuarios en
// app/admin/users/actions.ts (supabase.auth.admin.* — invitar/dar de
// baja cuentas — exige service role, no hay otra forma).
//
// En AMBOS casos la identidad/autorización real se valida con el
// cliente normal (RLS) ANTES de crear este — el webhook busca el
// `wa_id` en `whatsapp_connections` primero, y las acciones de
// app/admin/users/ llaman requirePlatformAdmin() primero. Nunca se
// crea este cliente como atajo para saltarse esa validación.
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
      "Falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
