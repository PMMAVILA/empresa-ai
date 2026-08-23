import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const createProductSchema = z.object({
  name: z.string().min(1),
  sku: z.string().optional().describe("Código interno, si lo mencionan."),
  price: z.number().optional().describe("A cuánto se vende."),
  cost: z.number().optional().describe("A cuánto se compra."),
  min_stock: z
    .number()
    .optional()
    .describe(
      "Cantidad mínima antes de avisar que se está por acabar. Sólo si la dicen; sin esto el producto no genera alertas de stock."
    ),
});

export const createProduct: AgentTool<z.infer<typeof createProductSchema>> = {
  name: "create_product",
  description:
    "Crea un producto en el catálogo del negocio. Usalo cuando mencionen algo que venden o compran y todavía no exista. Si además dicen a partir de qué cantidad quieren que les avise, pasá min_stock.",
  inputSchema: createProductSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createProductSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    // Evita duplicar un producto que ya existe (ej. el modelo confunde
    // "buscar" con "crear"). .limit(1) en vez de .maybeSingle(): si ya
    // hay duplicados viejos, .maybeSingle() tiraría error por "más de
    // una fila".
    const { data: existing } = await context.supabase
      .from("products")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .ilike("name", parsed.name)
      .limit(1);
    if (existing && existing.length > 0) {
      return {
        success: false,
        error: `Ya existe un producto llamado "${existing[0].name}" — buscalo en vez de crear uno nuevo.`,
      };
    }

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

// Contraparte de update_transaction: poder corregir un producto sin
// salir de la conversación (precio nuevo, costo, o el umbral de stock).
const updateProductSchema = z.object({
  product_id: z
    .string()
    .uuid()
    .describe("Id del producto. Buscalo con find_products si no lo tenés."),
  name: z.string().optional(),
  sku: z.string().optional(),
  price: z.number().optional(),
  cost: z.number().optional(),
  min_stock: z
    .number()
    .optional()
    .describe("Cantidad mínima antes de avisar. Mandá 0 para avisar sólo al quedarse sin stock."),
});

export const updateProduct: AgentTool<z.infer<typeof updateProductSchema>> = {
  name: "update_product",
  description:
    "Corrige un producto existente: nombre, código, precio, costo o la cantidad mínima que dispara la alerta de stock. Usalo cuando cambien un precio o pidan que les avise a partir de cierta cantidad — «el frasco ahora sale 95», «avisame cuando queden menos de 10».",
  inputSchema: updateProductSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const { product_id, ...cambios } = updateProductSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    // Sin campos que cambiar, un update vacío borraría nada pero
    // devolvería "listo" — mejor decir que no había qué hacer.
    if (Object.keys(cambios).length === 0) {
      return { success: false, error: "No me dijeron qué cambiar del producto." };
    }

    const { data, error } = await context.supabase
      .from("products")
      .update(cambios)
      .eq("id", product_id)
      .eq("organization_id", context.organizationId)
      .select("id, name, price, cost, min_stock")
      .maybeSingle();

    if (error) return { success: false, error: error.message };
    if (!data) return { success: false, error: "No encontré ese producto en este negocio." };
    return { success: true, data };
  },
};
