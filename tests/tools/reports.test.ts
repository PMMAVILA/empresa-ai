// Tier A (Paso 26) — "crear reporte" (sección 40 de la spec). Llama a
// un proveedor de IA real para la narrativa (generateNarrative) — el
// resto de la lógica (agregados, período) es determinística y vale
// la pena cubrirla igual, por eso queda en Tier A y no en Tier B.
import { describe, it, expect, afterEach } from "vitest";
import { createReport } from "@/lib/ai/tools/reports";
import { getQaOrgContext, HAY_CREDENCIALES_QA } from "../helpers/qa-org";

describe.skipIf(!HAY_CREDENCIALES_QA)("create_report — crear reporte", () => {
  const ctx = getQaOrgContext();
  let createdId: string | null = null;

  afterEach(async () => {
    if (createdId) {
      await ctx.supabase.from("reports").delete().eq("id", createdId);
      createdId = null;
    }
  });

  it("genera un reporte real con narrativa no vacía", async () => {
    const start = performance.now();
    const result = await createReport.execute({ period_type: "daily" }, ctx);
    console.log(`[tiempo] create_report: ${(performance.now() - start).toFixed(0)}ms`);

    expect(result.success).toBe(true);
    const data = result.data as { id: string; narrative: string; period_type: string };
    createdId = data.id;

    expect(data.period_type).toBe("daily");
    expect(data.narrative.trim().length).toBeGreaterThan(0);
  });
});
