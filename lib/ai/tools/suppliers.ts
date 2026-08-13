import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const createSupplierSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  tax_id: z.string().optional(),
});

export const createSupplier: AgentTool<z.infer<typeof createSupplierSchema>> = {
  name: "create_supplier",
  description: "Crea un proveedor nuevo en la organización.",
  inputSchema: createSupplierSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createSupplierSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    // Evita duplicar un proveedor que ya existe (ej. el modelo confunde
    // "buscar" con "crear"). .limit(1) en vez de .maybeSingle(): si ya
    // hay duplicados viejos, .maybeSingle() tiraría error por "más de
    // una fila".
    const { data: existing } = await context.supabase
      .from("suppliers")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .ilike("name", parsed.name)
      .limit(1);
    if (existing && existing.length > 0) {
      return {
        success: false,
        error: `Ya existe un proveedor llamado "${existing[0].name}" — buscalo en vez de crear uno nuevo.`,
      };
    }

    const { data, error } = await context.supabase
      .from("suppliers")
      .insert({ organization_id: context.organizationId, ...parsed })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const findSuppliersSchema = z.object({
  query: z.string().optional(),
});

export const findSuppliers: AgentTool<z.infer<typeof findSuppliersSchema>> = {
  name: "find_suppliers",
  description: "Busca proveedores de la organización por nombre.",
  inputSchema: findSuppliersSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findSuppliersSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("suppliers")
      .select("id, name, email, phone, tax_id")
      .eq("organization_id", context.organizationId);

    if (parsed.query) q = q.ilike("name", `%${parsed.query}%`);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
