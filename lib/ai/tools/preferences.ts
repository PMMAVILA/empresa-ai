import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, WRITE_ROLES } from "./helpers";

// Paso 22 (memoria de preferencias) — invocable desde el chat, ej.
// "quiero alertas de gastos mayores a S/500" o "prefiero los reportes
// semanales". Scoped a (user_id, organization_id) — nunca se mezcla
// con las preferencias de otro miembro de la misma organización.
const setPreferenceSchema = z.object({
  default_report_period: z
    .enum(["daily", "weekly", "monthly", "quarterly", "annual", "custom"])
    .optional(),
  alert_expense_threshold: z.number().optional(),
});

export const setPreference: AgentTool<z.infer<typeof setPreferenceSchema>> = {
  name: "set_preference",
  description:
    "Guarda una preferencia personal del usuario (ej. período preferido para reportes, o el monto a partir del cual le interesa que un gasto le llame la atención). Solo pasá los campos que el usuario mencionó explícitamente.",
  inputSchema: setPreferenceSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = setPreferenceSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const update: Record<string, unknown> = {
      user_id: context.userId,
      organization_id: context.organizationId,
      updated_at: new Date().toISOString(),
    };
    if (parsed.default_report_period !== undefined) {
      update.default_report_period = parsed.default_report_period;
    }
    if (parsed.alert_expense_threshold !== undefined) {
      update.alert_expense_threshold = parsed.alert_expense_threshold;
    }

    const { data, error } = await context.supabase
      .from("user_preferences")
      .upsert(update)
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
