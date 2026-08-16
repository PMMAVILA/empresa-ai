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
