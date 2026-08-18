import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { OrgSection } from "@/components/OrgShell";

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

/**
 * Control maestro — Parte B (vistas por rol, sección 36/Parte B de
 * antes): mismo contrato que requireOrg, pero además resuelve el rol
 * del que llama en esa organización y, si la vista pedida está
 * denegada para ese rol (`org_view_permissions`), redirige al Núcleo
 * — así la restricción es real (funciona por URL directa), no solo
 * cosmética (ocultar el ítem del riel). `owner` nunca se restringe.
 *
 * También devuelve `deniedViews` (todas las vistas denegadas para ese
 * rol en esa organización, no solo la pedida) para que `OrgShell`
 * pueda filtrar su propio menú sin una consulta aparte.
 */
export async function requireOrgView(orgId: string, viewKey: OrgSection) {
  const { supabase, user, org } = await requireOrg(orgId);

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", orgId)
    .eq("user_id", user.sub)
    .maybeSingle();

  const role = membership?.role as string | undefined;
  let deniedViews: string[] = [];

  if (role && role !== "owner") {
    // Control maestro Parte C: además de lo que diga el rol, se
    // aplican las excepciones puntuales de esta persona
    // (org_view_user_overrides) — allowed=true saca la vista del set
    // denegado aunque el rol la deniegue, allowed=false la agrega
    // aunque el rol la permita. La ausencia de excepción no cambia
    // nada (hereda el rol tal cual).
    const [{ data: roleDenied }, { data: myOverrides }] = await Promise.all([
      supabase
        .from("org_view_permissions")
        .select("view_key")
        .eq("organization_id", orgId)
        .eq("role", role),
      supabase
        .from("org_view_user_overrides")
        .select("view_key, allowed")
        .eq("organization_id", orgId)
        .eq("user_id", user.sub),
    ]);

    const denied = new Set((roleDenied ?? []).map((d) => d.view_key));
    for (const o of myOverrides ?? []) {
      if (o.allowed) denied.delete(o.view_key);
      else denied.add(o.view_key);
    }
    deniedViews = [...denied];

    if (viewKey !== "nucleo" && denied.has(viewKey)) {
      redirect(`/dashboard/org/${orgId}`);
    }
  }

  return { supabase, user, org, role, deniedViews };
}
