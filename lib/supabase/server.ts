import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Cliente para Server Components, Route Handlers y Server Actions.
// Crear uno nuevo por función/request — no guardarlo en una variable
// global (rompe con Fluid Compute / requests concurrentes).
//
// flowType: "implicit" (en vez del default "pkce" de @supabase/ssr):
// bug real encontrado en vivo al armar el flujo de confirmación de
// alta pública (signUp + emailRedirectTo) — con PKCE, exchangeCodeForSession()
// tira "PKCE code verifier not found in storage" pese a que la cookie
// del verifier SÍ está presente (tanto del lado del navegador como
// del servidor); es una incompatibilidad real entre cómo auth-js
// 2.112 nombra esas cookies (con un id de "flow" concurrente) y cómo
// @supabase/ssr 0.12.4 (la versión estable más nueva disponible) las
// busca. No hay ningún flujo de OAuth (signInWithOAuth) en esta app
// que necesite PKCE — Google se conecta aparte, por fuera de Supabase
// Auth (ver app/api/auth/google/callback) — así que "implicit" es
// seguro acá: el link de confirmación por email vuelve a mandar la
// sesión en el fragmento de la URL (#access_token=...), igual que ya
// funciona para las invitaciones (esas usan la API admin, que nunca
// pasó por PKCE).
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { flowType: "implicit" },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Llamado desde un Server Component — se puede ignorar
            // porque el middleware ya refresca la sesión.
          }
        },
      },
    }
  );
}
