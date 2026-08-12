import { createClient } from "@supabase/supabase-js";

// Cliente de navegador — usa la publishable key, segura de exponer.
export function createBrowserClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
}

// Cliente de servidor — misma key pública por ahora. Cuando se agregue
// autenticación (Paso 3) y RLS (Paso 5), las rutas de servidor que
// necesiten bypass de RLS usarán la service role key por separado,
// nunca expuesta al cliente.
export function createServerClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
}
