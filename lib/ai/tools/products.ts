import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const createProductSchema = z.object({
  name: z.string().min(1),
  sku: z.string().optional(),
  price: z.number().optional(),
  cost: z.number().optional(),
});

export const createProduct: AgentTool<z.infer<typeof createProductSchema>> = {
  name: "create_product",
  description: "Crea un producto nuevo en la organización.",
  inputSchema: createProductSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createProductSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase
      .from("products")
      .insert({ organization_id: context.organizationId, ...parsed })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const findProductsSchema = z.object({
  query: z.string().optional(),
});

export const findProducts: AgentTool<z.infer<typeof findProductsSchema>> = {
  name: "find_products",
  description: "Busca productos de la organización por nombre.",
  inputSchema: findProductsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findProductsSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("products")
      .select("id, name, sku, price, cost")
      .eq("organization_id", context.organizationId);

    if (parsed.query) q = q.ilike("name", `%${parsed.query}%`);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
