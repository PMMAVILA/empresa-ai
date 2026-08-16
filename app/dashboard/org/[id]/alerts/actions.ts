"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { generateFinancialAlerts } from "@/lib/alerts/generate";

// Paso 20 (Alertas inteligentes) — botón "Revisar alertas ahora". La
// página también genera al entrar (solo lectura, idempotente); esta
// acción es para refrescar sin recargar, o desde el chat.
export async function generateAlertsNow(orgId: string) {
  const supabase = await createClient();

  await generateFinancialAlerts(supabase, orgId);

  revalidatePath(`/dashboard/org/${orgId}/alerts`);
  redirect(`/dashboard/org/${orgId}/alerts`);
}

// Descartar es reversible (no borra el problema real, solo deja de
// mostrarlo) — sin confirm(), a diferencia de los borrados
// irreversibles del resto de la app (DeleteButton). Si la alerta
// escala de prioridad más adelante, generateFinancialAlerts la
// reactiva sola.
export async function dismissAlert(orgId: string, alertId: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  const { error } = await supabase
    .from("alerts")
    .update({ dismissed_at: new Date().toISOString(), dismissed_by: user?.sub ?? null })
    .eq("id", alertId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/alerts?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/alerts`);
}
