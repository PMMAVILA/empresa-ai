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

/**
 * Desvincular Telegram desde Preferencias.
 *
 * Hace lo mismo que `disconnectTelegram` de /dashboard/integrations —
 * y a propósito no la reusa: aquella se pasa directo como
 * `action={disconnectTelegram}`, así que su primer argumento ya es el
 * FormData y no le entra a dónde volver. Antes que cambiarle la firma
 * a una acción que ya funciona, van estas cuatro líneas que revalidan
 * la pantalla correcta.
 */
export async function disconnectTelegramDeOrg(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  await supabase.from("telegram_connections").delete().eq("user_id", user.sub);

  revalidatePath(`/dashboard/org/${orgId}/preferences`);
}
