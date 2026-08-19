import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Paso 25 (WhatsApp): cliente con SUPABASE_SERVICE_ROLE_KEY — bypasea
// la RLS por completo. Originalmente solo para el webhook de WhatsApp
// (sin cookies ni sesión de usuario, no hay con qué armar el cliente
// normal de lib/supabase/server.ts); Control maestro Parte B lo suma
// también para las acciones de gestión de usuarios en
// app/admin/users/actions.ts (supabase.auth.admin.* — invitar/dar de
// baja cuentas — exige service role, no hay otra forma). Un tercer
// uso: app/auth/signup/actions.ts — generateLink() para armar el
// email de confirmación por Resend en vez del mailer de Supabase
// (ver README, plantillas de email requieren plan Pro).
//
// En los dos primeros casos la identidad/autorización real se valida
// con el cliente normal (RLS) ANTES de crear este — el webhook busca
// el `wa_id` en `whatsapp_connections` primero, y las acciones de
// app/admin/users/ llaman requirePlatformAdmin() primero. Nunca se
// crea este cliente como atajo para saltarse esa validación. El alta
// pública es la única excepción real: no hay nada que autorizar
// antes, cualquiera puede registrarse — es el mismo alcance que ya
// tenía el signUp() público que reemplaza.
//
// NUNCA importar esto desde código que corre en el navegador ni desde
// nada que reciba organization_id/user_id directo del cliente sin
// validar — al no tener RLS, cualquier bug acá es un bug de seguridad
// real, no un error de permisos que la base atrapa sola.
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // El mensaje genérico ("falta A o B") no alcanzaba para depurar sin
  // acceso al dashboard de Vercel — el usuario agregó la variable y
  // redeployó, y el error siguió idéntico, sin forma de saber cuál de
  // las dos seguía faltando (o si faltaban ambas). Se listan las que
  // realmente están ausentes.
  const faltantes = [
    !url && "NEXT_PUBLIC_SUPABASE_URL",
    !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
  ].filter(Boolean);

  if (faltantes.length > 0) {
    throw new Error(
      `Falta configurar en Vercel: ${faltantes.join(", ")}. Revisar Settings → Environment Variables → entorno "Production" (no alcanza con Preview/Development), y redeployar después de guardar.`
    );
  }

  return createSupabaseClient(url as string, serviceRoleKey as string, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
