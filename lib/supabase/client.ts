import { createBrowserClient } from "@supabase/ssr";

// flowType: "implicit" — mismo criterio que lib/supabase/server.ts,
// para que ambos clientes coincidan (evita mezclar PKCE de uno con
// implicit del otro). Ver el comentario ahí para el detalle del bug
// real que esto evita.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { flowType: "implicit" } }
  );
}
