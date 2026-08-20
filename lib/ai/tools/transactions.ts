import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";

const itemSchema = z.object({
  product_id: z.string().uuid().optional(),
  description: z.string().optional(),
  quantity: z.number(),
  unit_price: z.number(),
  discount_amount: z
    .number()
    .optional()
    .describe("Rebaja sobre esta línea, en dinero. Sólo si mencionan un descuento."),
  tax_rate: z
    .number()
    .optional()
    .describe(
      "Tasa de impuesto como fracción: 0.18 para IGV. Omitila si el negocio no factura con impuesto (nota de venta)."
    ),
});

const createTransactionSchema = z.object({
  type: z.enum(["income", "expense"]),
  customer_id: z.string().uuid().optional(),
  supplier_id: z.string().uuid().optional(),
  transaction_date: z
    .string()
    .describe(
      "Fecha del movimiento en formato YYYY-MM-DD. Resolvé vos las expresiones relativas ('hoy', 'ayer', 'el martes') contra la fecha actual: la base rechaza cualquier otro formato."
    ),
  description: z.string().optional(),
  items: z.array(itemSchema).min(1).describe("Una línea por producto o concepto."),
  // Paso 27: opcional — dimensión de reporte ("qué sede vendió esto"),
  // solo tiene sentido en organizaciones con sedes. No dispara ningún
  // descuento de stock (ventas e inventario siguen desacoplados).
  location_id: z.string().uuid().optional(),
  // Bloque A: lo que hace que una venta sea una venta.
  is_tax_inclusive: z
    .boolean()
    .optional()
    .describe(
      "true (por defecto) = el precio dictado ya trae el IGV adentro, como se canta en el mostrador. false = se le suma."
    ),
  payment_method: z
    .string()
    .optional()
    .describe("Cómo pagaron, si lo dicen: efectivo, transferencia, yape, plin, tarjeta."),
  document_type: z
    .enum(["boleta", "factura", "nota_venta", "ticket"])
    .optional()
    .describe("Sólo si mencionan qué comprobante emitieron."),
});

// Reutiliza el RPC create_transaction, que desde la migración 0044b
// calcula descuento e impuesto además del total. La aritmética vive
// sólo en SQL a propósito: tenerla también acá sería dos versiones de
// lo mismo, y la de la base es la que manda.
export const createTransaction: AgentTool<z.infer<typeof createTransactionSchema>> = {
  name: "create_transaction",
  description:
    "Registra una venta (income) o un gasto (expense) con su detalle de líneas; el total se calcula solo, descontando primero y aplicando el impuesto sobre lo que queda. Usalo cuando cuenten algo que pasó — «vendí dos frascos a 90», «pagué 340 de luz». Si mencionan un cliente o proveedor que todavía no existe, creálo primero y pasá su id.",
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
      p_is_tax_inclusive: parsed.is_tax_inclusive ?? true,
      p_payment_method: parsed.payment_method ?? null,
      p_document_type: parsed.document_type ?? null,
    });

    if (error) return { success: false, error: error.message };
    return { success: true, data: { id: data } };
  },
};

const findTransactionsSchema = z.object({
  type: z.enum(["income", "expense"]).optional(),
  from_date: z.string().optional().describe("Desde esta fecha, formato YYYY-MM-DD."),
  to_date: z.string().optional().describe("Hasta esta fecha, formato YYYY-MM-DD."),
  location_id: z.string().uuid().optional(),
  solo_pendientes: z
    .boolean()
    .optional()
    .describe(
      "Si es true, devuelve sólo los que todavía tienen saldo sin cubrir. Usalo para responder quién debe o a quién se le debe, y para encontrar el movimiento antes de registrar un pago."
    ),
});

const LIMITE = 50;

export const findTransactions: AgentTool<z.infer<typeof findTransactionsSchema>> = {
  name: "find_transactions",
  description:
    "Busca ingresos y egresos del negocio, con su saldo pendiente. Filtrá por tipo, rango de fechas o sólo los que quedan por cobrar/pagar. Devuelve como máximo los 50 más recientes.",
  inputSchema: findTransactionsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findTransactionsSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("transactions")
      // `payments(amount)` viene anidado para poder calcular el saldo:
      // sin él, el modelo no tiene cómo saber qué movimiento cobrar
      // cuando le dicen "Rosa me pagó".
      .select(
        "id, type, transaction_date, total, currency, description, customers(name), suppliers(name), payments(amount)"
      )
      .eq("organization_id", context.organizationId)
      .order("transaction_date", { ascending: false })
      // Antes no tenía tope y devolvía la tabla entera. Con un año de
      // operación eso mete miles de filas en el contexto del modelo:
      // lento, caro, y a partir de cierto tamaño el pedido falla.
      .limit(LIMITE);

    if (parsed.type) q = q.eq("type", parsed.type);
    if (parsed.from_date) q = q.gte("transaction_date", parsed.from_date);
    if (parsed.to_date) q = q.lte("transaction_date", parsed.to_date);
    if (parsed.location_id) q = q.eq("location_id", parsed.location_id);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };

    const conSaldo = (data ?? []).map((t: any) => {
      const pagado = (t.payments ?? []).reduce(
        (a: number, p: any) => a + (Number(p.amount) || 0),
        0
      );
      const { payments, ...resto } = t;
      return {
        ...resto,
        pagado: Number(pagado.toFixed(2)),
        saldo: Number(((Number(t.total) || 0) - pagado).toFixed(2)),
      };
    });

    return {
      success: true,
      data: parsed.solo_pendientes ? conSaldo.filter((t) => t.saldo > 0.01) : conSaldo,
    };
  },
};

// El catálogo no tenía ninguna herramienta de modificación: un error
// dictado era permanente por voz. Se apoya en el RPC update_transaction
// (migración 0042a), que recalcula el total con la misma aritmética que
// create_transaction y se niega a dejarlo por debajo de lo ya cobrado.
const updateTransactionSchema = z.object({
  transaction_id: z
    .string()
    .uuid()
    .describe("Id del movimiento a corregir. Buscalo con find_transactions si no lo tenés."),
  transaction_date: z
    .string()
    .optional()
    .describe("Fecha corregida en formato YYYY-MM-DD. Omitila si no cambia."),
  description: z.string().optional(),
  customer_id: z.string().uuid().optional(),
  supplier_id: z.string().uuid().optional(),
  items: z
    .array(itemSchema)
    .optional()
    .describe(
      "El detalle COMPLETO corregido, no sólo la línea que cambia: reemplaza todas las líneas y recalcula el total. Omitilo si sólo cambian fecha, descripción o a quién se le vendió."
    ),
});

export const updateTransaction: AgentTool<z.infer<typeof updateTransactionSchema>> = {
  name: "update_transaction",
  description:
    "Corrige un movimiento ya registrado: la fecha, la descripción, a quién se le vendió o compró, o el detalle completo. Usalo cuando se corrijan sobre algo que ya cargaron — «eran tres y no dos», «fue el martes», «era para otro cliente». Para cambiar cantidades o precios mandá el detalle entero corregido.",
  inputSchema: updateTransactionSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = updateTransactionSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase.rpc("update_transaction", {
      org_id: context.organizationId,
      p_transaction_id: parsed.transaction_id,
      p_transaction_date: parsed.transaction_date ?? null,
      p_description: parsed.description ?? null,
      p_customer_id: parsed.customer_id ?? null,
      p_supplier_id: parsed.supplier_id ?? null,
      p_items: parsed.items ?? null,
    });

    if (error) return { success: false, error: error.message };
    return { success: true, data: { id: parsed.transaction_id, total: data } };
  },
};
