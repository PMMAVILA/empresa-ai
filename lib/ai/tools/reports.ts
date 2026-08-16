import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, WRITE_ROLES } from "./helpers";
import { resolvePeriodRange, type PeriodType } from "../../reports/periods";
import { computePeriodMetrics } from "../../reports/metrics";
import { generateNarrative } from "../../reports/narrative";

// Paso 19 (Reportes con storytelling) — invocable desde el chat, ej.
// "generame un reporte de este mes". Mismo cálculo que la Server
// Action de app/dashboard/org/[id]/reports/actions.ts.
const createReportSchema = z.object({
  period_type: z.enum(["daily", "weekly", "monthly", "quarterly", "annual", "custom"]),
  custom_start: z.string().optional(),
  custom_end: z.string().optional(),
});

export const createReport: AgentTool<z.infer<typeof createReportSchema>> = {
  name: "create_report",
  description:
    "Genera un reporte narrativo del negocio (no solo números) para un período — diario, semanal, mensual, trimestral, anual o personalizado ('custom' con custom_start/custom_end en formato YYYY-MM-DD). Compara contra el período anterior.",
  inputSchema: createReportSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createReportSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let range;
    try {
      range = resolvePeriodRange(
        parsed.period_type as PeriodType,
        parsed.custom_start,
        parsed.custom_end
      );
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }

    const [current, previous] = await Promise.all([
      computePeriodMetrics(context.supabase, context.organizationId, {
        start: range.start,
        end: range.end,
      }),
      computePeriodMetrics(context.supabase, context.organizationId, {
        start: range.previousStart,
        end: range.previousEnd,
      }),
    ]);

    let narrative: string;
    try {
      narrative = await generateNarrative(range.label, current, previous);
    } catch {
      return {
        success: false,
        error: "No se pudo generar la narrativa del reporte en este momento — probá de nuevo en unos minutos.",
      };
    }

    const { data, error } = await context.supabase
      .from("reports")
      .insert({
        organization_id: context.organizationId,
        period_type: parsed.period_type,
        period_start: range.start,
        period_end: range.end,
        metrics: { current, previous },
        narrative,
        created_by: context.userId,
      })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
