import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES } from "./helpers";
import { generateFinancialAlerts } from "../../alerts/generate";

// Paso 20 (Alertas inteligentes) — invocable desde el chat, ej.
// "¿tengo alertas pendientes?". READ_ROLES: aunque por dentro
// sincroniza (escribe) la tabla alerts, es una escritura derivada e
// idempotente (mismo criterio que get_inventory_status), no una
// acción de negocio que el usuario deba autorizar explícitamente.
const checkAlertsSchema = z.object({});

export const checkAlerts: AgentTool<z.infer<typeof checkAlertsSchema>> = {
  name: "check_alerts",
  description:
    "Revisa y devuelve las alertas activas del negocio (por ahora, deudas vencidas con proveedores, priorizadas). Genera alertas nuevas si corresponde antes de listarlas.",
  inputSchema: checkAlertsSchema,
  requiredRoles: READ_ROLES,
  async execute(_input, context) {
    await assertRole(context, this.requiredRoles);

    await generateFinancialAlerts(context.supabase, context.organizationId);

    const { data, error } = await context.supabase
      .from("alerts")
      .select("id, type, priority, message, created_at")
      .eq("organization_id", context.organizationId)
      .is("dismissed_at", null)
      .order("created_at", { ascending: false });

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
