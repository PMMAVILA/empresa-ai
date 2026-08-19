import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, WRITE_ROLES } from "./helpers";

// La tabla `payments` sostiene "cuentas por cobrar", "cuentas por
// pagar" y el generador de alertas financieras, pero hasta acá no
// tenía ninguna herramienta: el asistente podía registrar la venta,
// decirte que te deben y alertarte de la deuda, pero no anotar que te
// pagaron. Para quien usa sólo la voz eso significaba que el saldo por
// cobrar nunca bajaba.
const recordPaymentSchema = z.object({
  transaction_id: z
    .string()
    .uuid()
    .describe(
      "Id del movimiento que se está pagando. Sacalo de find_transactions, que devuelve el saldo pendiente de cada uno."
    ),
  amount: z.number().positive().describe("Importe pagado. Puede ser un pago parcial."),
  payment_date: z
    .string()
    .optional()
    .describe("Fecha del pago en formato YYYY-MM-DD. Si no la dicen, omitila y se usa hoy."),
  method: z
    .string()
    .optional()
    .describe("Cómo pagó, si lo mencionan: efectivo, transferencia, yape, plin, tarjeta."),
  notes: z.string().optional(),
});

export const recordPayment: AgentTool<z.infer<typeof recordPaymentSchema>> = {
  name: "record_payment",
  description:
    "Registra un pago (total o parcial) sobre un movimiento existente. Usalo cuando digan que un cliente les pagó o que ellos le pagaron a un proveedor — por ejemplo «Rosa me pagó los 215 soles» o «le pagué la mitad a la distribuidora». Si no sabés a qué movimiento corresponde, buscá primero con find_transactions.",
  inputSchema: recordPaymentSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = recordPaymentSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    // El movimiento tiene que ser de esta organización. RLS ya lo
    // garantiza, pero si no existe conviene un mensaje que se entienda
    // en vez de un error de clave foránea.
    const { data: tx } = await context.supabase
      .from("transactions")
      .select("id, total, type, payments(amount)")
      .eq("id", parsed.transaction_id)
      .eq("organization_id", context.organizationId)
      .maybeSingle();

    if (!tx) {
      return { success: false, error: "No encontré ese movimiento en este negocio." };
    }

    const pagado = ((tx.payments ?? []) as { amount: number }[]).reduce(
      (a, p) => a + (Number(p.amount) || 0),
      0
    );
    const saldo = (Number(tx.total) || 0) - pagado;

    // Sobrepagar es casi siempre un error de dictado (un monto mal
    // entendido), y deja el movimiento con saldo negativo, que después
    // aparece como "saldado" en los widgets. Se rechaza con el número
    // real para que la persona pueda corregirlo en la misma vuelta.
    if (parsed.amount > saldo + 0.01) {
      return {
        success: false,
        error:
          saldo <= 0.01
            ? "Ese movimiento ya está saldado por completo."
            : `Ese pago (${parsed.amount}) es mayor al saldo pendiente (${saldo.toFixed(2)}). Confirmá el importe.`,
      };
    }

    const { data, error } = await context.supabase
      .from("payments")
      .insert({
        organization_id: context.organizationId,
        transaction_id: parsed.transaction_id,
        amount: parsed.amount,
        payment_date: parsed.payment_date ?? new Date().toISOString().slice(0, 10),
        method: parsed.method ?? null,
        notes: parsed.notes ?? null,
      })
      .select("id, amount, payment_date, method")
      .single();

    if (error) return { success: false, error: error.message };

    const restante = saldo - parsed.amount;
    return {
      success: true,
      data: {
        ...data,
        saldo_restante: Number(restante.toFixed(2)),
        queda_saldado: restante <= 0.01,
      },
    };
  },
};
