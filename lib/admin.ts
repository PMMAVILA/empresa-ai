import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Guardia de las pantallas de /admin (control maestro de plataforma).
 * El perfil de control maestro no se puede auto-otorgar desde la
 * app — solo existe si alguien fue cargado por SQL directo en
 * platform_admins. am_i_platform_admin() solo informa sobre uno
 * mismo (nunca filtra quién más es admin), así que es seguro
 * exponerla a cualquier autenticado. Mismo criterio que requireOrg:
 * si no corresponde, redirige sin explicar por qué.
 */
export async function requirePlatformAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const { data: isAdmin } = await supabase.rpc("am_i_platform_admin");

  if (!isAdmin) {
    redirect("/dashboard");
  }

  return { supabase, user };
}
