import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

// Paso 21 (Tareas) — invocable desde el chat, ej. "recordame revisar
// el inventario mañana".
const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  due_date: z.string().optional(),
});

export const createTask: AgentTool<z.infer<typeof createTaskSchema>> = {
  name: "create_task",
  description: "Crea una tarea (pendiente) para la organización. Usalo cuando el usuario te pida recordarle o agendarle algo.",
  inputSchema: createTaskSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createTaskSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase
      .from("tasks")
      .insert({
        organization_id: context.organizationId,
        title: parsed.title,
        description: parsed.description ?? null,
        priority: parsed.priority ?? "medium",
        due_date: parsed.due_date ?? null,
        source: "ai",
      })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const findTasksSchema = z.object({
  status: z.enum(["pending", "in_progress", "done"]).optional(),
});

export const findTasks: AgentTool<z.infer<typeof findTasksSchema>> = {
  name: "find_tasks",
  description: "Busca las tareas de la organización, opcionalmente filtradas por estado.",
  inputSchema: findTasksSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findTasksSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("tasks")
      .select("id, title, description, status, priority, due_date, source")
      .eq("organization_id", context.organizationId);

    if (parsed.status) q = q.eq("status", parsed.status);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
