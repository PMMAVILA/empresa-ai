// Paso 27 (piloto real: Amaranta Perfumería, 2 sedes con stock
// separado). Mismo patrón que suppliers.ts.
import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const createLocationSchema = z.object({
  name: z.string().min(1),
  address: z.string().optional(),
});

export const createLocation: AgentTool<z.infer<typeof createLocationSchema>> = {
  name: "create_location",
  description: "Crea una sede/sucursal nueva de la organización.",
  inputSchema: createLocationSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createLocationSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data: existing } = await context.supabase
      .from("locations")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .ilike("name", parsed.name)
      .limit(1);
    if (existing && existing.length > 0) {
      return {
        success: false,
        error: `Ya existe una sede llamada "${existing[0].name}" — buscala en vez de crear una nueva.`,
      };
    }

    const { data, error } = await context.supabase
      .from("locations")
      .insert({ organization_id: context.organizationId, ...parsed })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const findLocationsSchema = z.object({
  query: z.string().optional(),
});

export const findLocations: AgentTool<z.infer<typeof findLocationsSchema>> = {
  name: "find_locations",
  description: "Busca las sedes/sucursales de la organización.",
  inputSchema: findLocationsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findLocationsSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("locations")
      .select("id, name, address")
      .eq("organization_id", context.organizationId);

    if (parsed.query) q = q.ilike("name", `%${parsed.query}%`);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
