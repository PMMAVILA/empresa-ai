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
      .eq("organization_id", context.organizationId)
      .order("due_date", { ascending: true, nullsFirst: false })
      // Sin tope devolvía la tabla entera; con el tiempo eso es todo el
      // histórico de tareas cerradas dentro del contexto del modelo.
      .limit(50);

    if (parsed.status) q = q.eq("status", parsed.status);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

// "Marcá como hecha la de llamar al proveedor" es el pedido más
// natural que existe sobre una lista de tareas, y era el que faltaba:
// había crear y buscar, no cerrar.
const completeTaskSchema = z.object({
  task_id: z
    .string()
    .uuid()
    .describe("Id de la tarea. Si no lo tenés, buscala primero con find_tasks."),
  status: z
    .enum(["pending", "in_progress", "done"])
    .optional()
    .describe("Estado nuevo. Por defecto 'done'; usá 'in_progress' si dicen que la empezaron."),
});

export const completeTask: AgentTool<z.infer<typeof completeTaskSchema>> = {
  name: "complete_task",
  description:
    "Marca una tarea como hecha (o en curso). Usalo cuando digan que ya terminaron algo pendiente — por ejemplo «ya llamé al proveedor» o «marcá como hecha la de revisar el stock».",
  inputSchema: completeTaskSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = completeTaskSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase
      .from("tasks")
      .update({ status: parsed.status ?? "done" })
      .eq("id", parsed.task_id)
      .eq("organization_id", context.organizationId)
      .select("id, title, status")
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: "No encontré esa tarea en este negocio." };
    return { success: true, data };
  },
};
