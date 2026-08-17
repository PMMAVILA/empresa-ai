import { createServiceClient } from "@/lib/supabase/service";
import type { AgentContext } from "@/lib/ai/tools/types";

// Organización dedicada a pruebas automatizadas (Paso 26) — nunca las
// organizaciones reales del usuario. Creada una sola vez a mano, con
// el único usuario real del proyecto como owner (assertRole necesita
// una fila real en organization_members, no se puede mockear).
export const QA_ORG_ID = "d2b694a2-00d7-4808-ab53-466a6e8fc65f";
export const QA_USER_ID = "04f6f508-4d1f-4f93-a473-d8a5b1274ce1";

// Mismo cliente que usa el webhook de WhatsApp (Paso 25) — service
// role, sin RLS. Los tests no tienen cookies de sesión de navegador,
// así que es el único cliente utilizable acá.
export function getQaOrgContext(): AgentContext {
  return {
    supabase: createServiceClient() as unknown as AgentContext["supabase"],
    organizationId: QA_ORG_ID,
    userId: QA_USER_ID,
  };
}
