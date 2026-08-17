import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const recordMovementSchema = z.object({
  product_id: z.string().uuid(),
  movement_type: z.enum(["in", "out", "adjustment"]),
  quantity: z.number(),
  notes: z.string().optional(),
  // Paso 27: opcional — solo tiene sentido en organizaciones con
  // sedes (ej. Amaranta Perfumería). Si no se manda, el stock queda
  // a nivel organización, igual que siempre.
  location_id: z.string().uuid().optional(),
});

// El trigger apply_inventory_movement (Paso 7b, extendido en el Paso
// 27 para agregar por sede) actualiza el stock agregado
// automáticamente — acá solo insertamos el movimiento.
export const recordInventoryMovement: AgentTool<z.infer<typeof recordMovementSchema>> = {
  name: "record_inventory_movement",
  description: "Registra una entrada, salida o ajuste de inventario para un producto, opcionalmente en una sede específica.",
  inputSchema: recordMovementSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = recordMovementSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase
      .from("inventory_movements")
      .insert({ organization_id: context.organizationId, ...parsed })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const getInventoryStatusSchema = z.object({
  product_id: z.string().uuid().optional(),
  location_id: z.string().uuid().optional(),
});

export const getInventoryStatus: AgentTool<z.infer<typeof getInventoryStatusSchema>> = {
  name: "get_inventory_status",
  description: "Consulta el stock actual (de un producto o de todos, opcionalmente filtrado por sede).",
  inputSchema: getInventoryStatusSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = getInventoryStatusSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("inventory")
      .select("id, quantity, location_id, products(id, name), locations(id, name)")
      .eq("organization_id", context.organizationId);

    if (parsed.product_id) q = q.eq("product_id", parsed.product_id);
    if (parsed.location_id) q = q.eq("location_id", parsed.location_id);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
