import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const createCustomerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  tax_id: z.string().optional(),
});

export const createCustomer: AgentTool<z.infer<typeof createCustomerSchema>> = {
  name: "create_customer",
  description: "Crea un cliente nuevo en la organización.",
  inputSchema: createCustomerSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createCustomerSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    // Evita duplicar un cliente que ya existe (ej. el modelo confunde
    // "buscar" con "crear" y termina repitiendo el mismo registro dos
    // veces) — se corta acá, en código, antes de escribir nada.
    // .limit(1) en vez de .maybeSingle(): si ya hay duplicados viejos
    // en la tabla, .maybeSingle() tiraría error por "más de una fila".
    const { data: existing } = await context.supabase
      .from("customers")
      .select("id, name")
      .eq("organization_id", context.organizationId)
      .ilike("name", parsed.name)
      .limit(1);
    if (existing && existing.length > 0) {
      return {
        success: false,
        error: `Ya existe un cliente llamado "${existing[0].name}" — buscalo en vez de crear uno nuevo.`,
      };
    }

    const { data, error } = await context.supabase
      .from("customers")
      .insert({ organization_id: context.organizationId, ...parsed })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const findCustomersSchema = z.object({
  query: z.string().optional(),
});

export const findCustomers: AgentTool<z.infer<typeof findCustomersSchema>> = {
  name: "find_customers",
  description: "Busca clientes de la organización por nombre.",
  inputSchema: findCustomersSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findCustomersSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("customers")
      .select("id, name, email, phone, tax_id")
      .eq("organization_id", context.organizationId);

    if (parsed.query) q = q.ilike("name", `%${parsed.query}%`);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
