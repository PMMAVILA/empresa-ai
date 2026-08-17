"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";

// Todas las acciones de este archivo pasan primero por
// requirePlatformAdmin() — no alcanza con que las RPCs de abajo
// validen is_platform_admin() server-side (aunque también lo hacen,
// defensa en profundidad, mismo criterio que assertRole en el resto
// del proyecto): así ni siquiera se intenta la llamada si no
// corresponde.

export async function restoreOrg(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("restore_organization", { org_id: orgId });

  if (error) {
    redirect("/admin?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin");
}

export async function deleteOrgAsAdmin(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("soft_delete_organization", { org_id: orgId });

  if (error) {
    redirect("/admin?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin");
}

// "Ver por dentro": el control maestro se une como miembro real
// (viewer) y se lo manda a la pantalla normal de esa organización —
// mismo camino que cualquier miembro, nada de un visor aparte.
export async function joinOrgAsAdmin(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("admin_join_organization", { org_id: orgId });

  if (error) {
    redirect("/admin?error=" + encodeURIComponent(error.message));
  }

  redirect(`/dashboard/org/${orgId}`);
}
