import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Guardia común de las pantallas de una organización: exige sesión,
 * verifica que la organización exista (y que RLS la deje ver) y
 * devuelve lo que el cromo necesita para dibujarse.
 */
export async function requireOrg(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("id, name")
    .eq("id", orgId)
    .single();

  if (!org) {
    redirect("/dashboard");
  }

  return { supabase, user, org };
}
