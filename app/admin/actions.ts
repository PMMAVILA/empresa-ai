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

// Para cuando el control maestro arma una organización él mismo (ej.
// durante una llamada) sin pasar por el onboarding con IA. Sin
// membresía inicial — el owner se asigna después desde /admin/users.
export async function createOrgAsAdmin(formData: FormData) {
  const { supabase } = await requirePlatformAdmin();
  const orgName = formData.get("name") as string;

  const { error } = await supabase.rpc("admin_create_organization", { org_name: orgName });

  if (error) {
    redirect("/admin?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin");
}

// Exige que ya esté archivada (soft_delete primero) — doble
// confirmación contra algo irreversible.
export async function hardDeleteOrgAsAdmin(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("hard_delete_organization", { org_id: orgId });

  if (error) {
    redirect("/admin?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin");
}
