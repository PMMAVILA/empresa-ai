import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const itemSchema = z.object({
  product_id: z.string().uuid().optional(),
  description: z.string().optional(),
  quantity: z.number(),
  unit_price: z.number(),
});

const createTransactionSchema = z.object({
  type: z.enum(["income", "expense"]),
  customer_id: z.string().uuid().optional(),
  supplier_id: z.string().uuid().optional(),
  transaction_date: z.string(),
  description: z.string().optional(),
  items: z.array(itemSchema).min(1),
  // Paso 27: opcional — dimensión de reporte ("qué sede vendió esto"),
  // solo tiene sentido en organizaciones con sedes. No dispara ningún
  // descuento de stock (ventas e inventario siguen desacoplados).
  location_id: z.string().uuid().optional(),
});

// Reutiliza el RPC create_transaction (Paso 7b) — cubre create_expense
// y create_sale de la sección 13, según "type". No duplica la lógica
// de cálculo del total, que ya vive en el RPC.
export const createTransaction: AgentTool<z.infer<typeof createTransactionSchema>> = {
  name: "create_transaction",
  description:
    "Crea un ingreso o egreso con sus líneas de detalle (equivalente a create_sale/create_expense).",
  inputSchema: createTransactionSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createTransactionSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase.rpc("create_transaction", {
      org_id: context.organizationId,
      p_type: parsed.type,
      p_customer_id: parsed.customer_id ?? null,
      p_supplier_id: parsed.supplier_id ?? null,
      p_transaction_date: parsed.transaction_date,
      p_description: parsed.description ?? null,
      p_items: parsed.items,
      p_location_id: parsed.location_id ?? null,
    });

    if (error) return { success: false, error: error.message };
    return { success: true, data: { id: data } };
  },
};

const findTransactionsSchema = z.object({
  type: z.enum(["income", "expense"]).optional(),
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  location_id: z.string().uuid().optional(),
});

export const findTransactions: AgentTool<z.infer<typeof findTransactionsSchema>> = {
  name: "find_transactions",
  description: "Busca ingresos/egresos de la organización, opcionalmente filtrados por tipo y rango de fechas.",
  inputSchema: findTransactionsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findTransactionsSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("transactions")
      .select("id, type, transaction_date, total, description, customers(name), suppliers(name)")
      .eq("organization_id", context.organizationId)
      .order("transaction_date", { ascending: false });

    if (parsed.type) q = q.eq("type", parsed.type);
    if (parsed.from_date) q = q.gte("transaction_date", parsed.from_date);
    if (parsed.to_date) q = q.lte("transaction_date", parsed.to_date);
    if (parsed.location_id) q = q.eq("location_id", parsed.location_id);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
