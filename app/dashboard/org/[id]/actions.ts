"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function addMember(orgId: string, formData: FormData) {
  const supabase = await createClient();
  const email = formData.get("email") as string;
  const role = formData.get("role") as string;
  // Control maestro Parte C: sede opcional (segmenta el código de
  // agente) — "" del <select> cuando no hay sedes cargadas o se
  // dejó "Sin sede asignada".
  const locationId = (formData.get("location_id") as string) || null;

  const { error } = await supabase.rpc("add_organization_member", {
    org_id: orgId,
    member_email: email,
    member_role: role,
    p_location_id: locationId,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings/team?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings/team`);
  // El Núcleo muestra el equipo en modo lectura: también hay que
  // refrescarlo o queda con la lista vieja.
  revalidatePath(`/dashboard/org/${orgId}`);
}

// Contraparte de "Ver por dentro" en /admin: el control maestro sale
// de la organización a la que se unió como viewer transparente.
export async function leaveAsAdmin(orgId: string) {
  const supabase = await createClient();

  const { error } = await supabase.rpc("admin_leave_organization", { org_id: orgId });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings/team?error=` + encodeURIComponent(error.message)
    );
  }

  redirect("/admin");
}

// Pedido explícito del usuario: dueño/a y manager (no cualquier
// "admin") pueden sacar gente de su propio equipo. La función
// remove_organization_member valida el rol server-side (y también
// deja pasar a un control maestro de plataforma) y nunca deja sacar
// al último owner — mismo criterio de defensa en profundidad que
// add_organization_member de arriba.
export async function removeMember(orgId: string, memberUserId: string) {
  const supabase = await createClient();

  const { error } = await supabase.rpc("remove_organization_member", {
    org_id: orgId,
    member_user_id: memberUserId,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings/team?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings/team`);
  // El Núcleo muestra el equipo en modo lectura: también hay que
  // refrescarlo o queda con la lista vieja.
  revalidatePath(`/dashboard/org/${orgId}`);
}
