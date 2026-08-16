// Paso 19 (Reportes con storytelling). Misma lógica de agregación que
// ya usa el dashboard (Paso 17-18, app/dashboard/org/[id]/page.tsx)
// para ingresos/egresos/utilidad — acá parametrizada por un rango de
// fechas arbitrario en vez de "mes actual" fijo, para poder calcular
// el período actual Y el anterior (comparación de la narrativa).
//
// Deliberadamente NO incluye cuentas por cobrar/pagar ni valor de
// inventario: esos son estados actuales (foto de hoy), no algo que
// tenga sentido reconstruir "como estaba" en una fecha pasada sin
// filtrar pagos por fecha (fuera de alcance) — ya están visibles en
// tiempo real en el dashboard, no hace falta duplicarlos acá.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface PeriodMetrics {
  start: string;
  end: string;
  incomeTotal: number;
  expenseTotal: number;
  profit: number;
  transactionCount: number;
  totalCustomers: number;
  recurringCustomers: number;
}

export async function computePeriodMetrics(
  supabase: SupabaseClient,
  organizationId: string,
  range: { start: string; end: string }
): Promise<PeriodMetrics> {
  const { data: txs } = await supabase
    .from("transactions")
    .select("type, total, customer_id")
    .eq("organization_id", organizationId)
    .gte("transaction_date", range.start)
    .lte("transaction_date", range.end);

  let incomeTotal = 0;
  let expenseTotal = 0;
  const customerCounts = new Map<string, number>();

  for (const tx of txs ?? []) {
    const total = Number(tx.total) || 0;
    if (tx.type === "income") {
      incomeTotal += total;
    } else {
      expenseTotal += total;
    }
    if (tx.customer_id) {
      customerCounts.set(tx.customer_id, (customerCounts.get(tx.customer_id) ?? 0) + 1);
    }
  }

  let recurringCustomers = 0;
  for (const count of customerCounts.values()) {
    if (count >= 2) recurringCustomers += 1;
  }

  return {
    start: range.start,
    end: range.end,
    incomeTotal,
    expenseTotal,
    profit: incomeTotal - expenseTotal,
    transactionCount: txs?.length ?? 0,
    totalCustomers: customerCounts.size,
    recurringCustomers,
  };
}
