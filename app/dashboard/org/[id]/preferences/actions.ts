"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Paso 22 (memoria de preferencias) — scoped a (user_id,
// organization_id), nunca solo a la organización: cada miembro tiene
// las suyas, no se mezclan entre usuarios.
export async function savePreferences(orgId: string, formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const period = (formData.get("default_report_period") as string) || null;
  const thresholdRaw = formData.get("alert_expense_threshold") as string;

  const { error } = await supabase.from("user_preferences").upsert({
    user_id: user.sub,
    organization_id: orgId,
    default_report_period: period,
    alert_expense_threshold: thresholdRaw ? Number(thresholdRaw) : null,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/preferences?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/preferences`);
  redirect(`/dashboard/org/${orgId}/preferences`);
}
