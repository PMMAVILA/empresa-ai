// Tier A (Paso 26) — "crear tarea" (sección 40 de la spec).
import { describe, it, expect, afterEach } from "vitest";
import { createTask, findTasks } from "@/lib/ai/tools/tasks";
import { getQaOrgContext, HAY_CREDENCIALES_QA } from "../helpers/qa-org";

describe.skipIf(!HAY_CREDENCIALES_QA)("create_task / find_tasks — crear tarea", () => {
  const ctx = getQaOrgContext();
  let createdId: string | null = null;
  const title = `[QA] Tarea ${crypto.randomUUID().slice(0, 8)}`;

  afterEach(async () => {
    if (createdId) {
      await ctx.supabase.from("tasks").delete().eq("id", createdId);
      createdId = null;
    }
  });

  it("crea una tarea real y aparece al buscarla por estado pendiente", async () => {
    const start = performance.now();
    const created = await createTask.execute({ title, priority: "medium" }, ctx);
    console.log(`[tiempo] create_task: ${(performance.now() - start).toFixed(0)}ms`);

    expect(created.success).toBe(true);
    createdId = (created.data as { id: string }).id;

    const found = await findTasks.execute({ status: "pending" }, ctx);
    expect(found.success).toBe(true);
    const rows = found.data as { id: string; title: string }[];
    expect(rows.some((r) => r.id === createdId)).toBe(true);
  });
});
