"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolvePeriodRange, type PeriodType } from "@/lib/reports/periods";
import { computePeriodMetrics } from "@/lib/reports/metrics";
import { generateNarrative } from "@/lib/reports/narrative";

// Paso 19 (Reportes con storytelling): calcula el período actual y el
// anterior, genera la narrativa vía IA (failover de texto, ver
// lib/ai/providers.ts) y persiste el reporte — nunca se recalcula en
// cada visita.
export async function generateReport(orgId: string, formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  if (!user) {
    redirect("/auth/login");
  }

  const periodType = formData.get("period_type") as PeriodType;
  const customStart = (formData.get("custom_start") as string) || null;
  const customEnd = (formData.get("custom_end") as string) || null;

  let range;
  try {
    range = resolvePeriodRange(periodType, customStart, customEnd);
  } catch (err) {
    redirect(
      `/dashboard/org/${orgId}/reports?error=` + encodeURIComponent((err as Error).message)
    );
  }

  const [current, previous] = await Promise.all([
    computePeriodMetrics(supabase, orgId, { start: range.start, end: range.end }),
    computePeriodMetrics(supabase, orgId, { start: range.previousStart, end: range.previousEnd }),
  ]);

  let narrative: string;
  try {
    narrative = await generateNarrative(range.label, current, previous);
  } catch {
    redirect(
      `/dashboard/org/${orgId}/reports?error=` +
        encodeURIComponent(
          "No se pudo generar la narrativa del reporte en este momento — probá de nuevo en unos minutos."
        )
    );
  }

  const { error } = await supabase.from("reports").insert({
    organization_id: orgId,
    period_type: periodType,
    period_start: range.start,
    period_end: range.end,
    metrics: { current, previous },
    narrative,
    created_by: user.sub,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/reports?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/reports`);
  redirect(`/dashboard/org/${orgId}/reports`);
}

export async function deleteReport(orgId: string, id: string) {
  const supabase = await createClient();

  const { error } = await supabase.from("reports").delete().eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/reports?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/reports`);
}
