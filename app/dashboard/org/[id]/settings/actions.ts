"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Paso 23 (Freemium): no hay pasarela de pago todavía (ni en la spec
// ni en el código) — este es un toggle manual para owner/admin, sirve
// para demo/pruebas y deja el modelo de datos listo para cuando haya
// cobro real. La función RPC valida el rol server-side además de la
// RLS (mismo criterio que add_organization_member).
export async function updateOrgPlan(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const newPlan = formData.get("plan") as string;

  const { error } = await supabase.rpc("update_organization_plan", {
    org_id: orgId,
    new_plan: newPlan,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings`);
}

// Control maestro (ver README): soft-delete, nunca borrado real —
// evita el bug ya documentado de "borrar organización rompe
// auditoría". La función soft_delete_organization valida server-side
// que quien llama sea owner/admin de esa organización (o control
// maestro), mismo criterio que updateOrgPlan de arriba.
export async function deleteOrganization(orgId: string) {
  const supabase = await createClient();

  const { error } = await supabase.rpc("soft_delete_organization", {
    org_id: orgId,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings?error=` + encodeURIComponent(error.message)
    );
  }

  redirect("/dashboard");
}

// Control maestro — Parte B: matriz de vistas por rol. La RPC valida
// is_org_admin(org_id) (owner/admin de ESTA organización) o
// is_platform_admin() — mismo criterio de siempre.
export async function setViewPermission(
  orgId: string,
  role: string,
  viewKey: string,
  allowed: boolean
) {
  const supabase = await createClient();

  const { error } = await supabase.rpc("set_org_view_permission", {
    org_id: orgId,
    p_role: role,
    p_view_key: viewKey,
    allowed,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings`);
}

// Control maestro — Parte C: excepción de vista para UNA persona
// puntual, encima de lo que diga su rol. Misma autorización que
// setViewPermission (is_org_admin(org_id) o is_platform_admin()),
// pero la RPC además valida que esa persona no sea owner (siempre ve
// todo, no admite excepciones).
export async function setUserViewOverride(
  orgId: string,
  userId: string,
  viewKey: string,
  override: "allow" | "deny" | "inherit"
) {
  const supabase = await createClient();

  const { error } = await supabase.rpc("set_org_view_user_override", {
    org_id: orgId,
    target_user_id: userId,
    p_view_key: viewKey,
    override,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings`);
}
