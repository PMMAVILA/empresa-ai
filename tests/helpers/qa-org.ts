import { createServiceClient } from "@/lib/supabase/service";
import type { AgentContext } from "@/lib/ai/tools/types";

// Organización dedicada a pruebas automatizadas (Paso 26) — nunca las
// organizaciones reales del usuario. Creada una sola vez a mano, con
// el único usuario real del proyecto como owner (assertRole necesita
// una fila real en organization_members, no se puede mockear).
export const QA_ORG_ID = "d2b694a2-00d7-4808-ab53-466a6e8fc65f";
export const QA_USER_ID = "04f6f508-4d1f-4f93-a473-d8a5b1274ce1";

/**
 * Si hay con qué hablarle a la base real.
 *
 * Estas pruebas son de integración: usan service role contra el
 * proyecto de verdad. Quien no tenga esas variables (CI, una máquina
 * recién clonada, cualquiera que no sea el dueño del proyecto) tiene
 * que poder correr `npm test` igual — por eso los suites que dependen
 * de esto se saltean con `describe.skipIf` en vez de explotar.
 */
export const HAY_CREDENCIALES_QA =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;

let cliente: ReturnType<typeof createServiceClient> | null = null;

export function getQaOrgContext(): AgentContext {
  return {
    // Getter y no un valor: el cuerpo de un `describe` se evalúa
    // durante la recolección aunque el suite esté salteado, así que
    // crear el cliente acá tiraba "Falta NEXT_PUBLIC_SUPABASE_URL o
    // SUPABASE_SERVICE_ROLE_KEY" antes de que el skip pudiera actuar.
    // Así el cliente se crea recién cuando alguien lo usa de verdad.
    get supabase() {
      if (!cliente) cliente = createServiceClient();
      return cliente as unknown as AgentContext["supabase"];
    },
    organizationId: QA_ORG_ID,
    userId: QA_USER_ID,
  };
}
