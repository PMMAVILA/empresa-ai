// Paso 20 (Alertas inteligentes, sección 21 de la especificación).
// Alcance: solo alertas financieras de cuentas por pagar vencidas —
// mismo cálculo de saldo pendiente que ya usa el dashboard (Paso 18,
// app/dashboard/org/[id]/page.tsx). "No enviar demasiadas alertas":
// sincroniza contra lo que ya existe en vez de insertar de nuevo cada
// vez — crea lo nuevo, escala (y reactiva si estaba descartada) lo que
// subió de prioridad, refresca el mensaje de lo que sigue igual sin
// tocar el descarte, y borra lo que ya se resolvió (se pagó).
//
// Paso 21: una alerta NUEVA de prioridad "critical" también crea una
// tarea vinculada (source: "alert") — el caso concreto de "tarea
// disparada por evento" de la spec, sin necesitar cron ni IA. Solo en
// la creación (no en cada refresh) para no duplicar tareas por la
// misma deuda.
import type { SupabaseClient } from "@supabase/supabase-js";

const OVERDUE_THRESHOLDS: { minDays: number; priority: string }[] = [
  { minDays: 90, priority: "critical" },
  { minDays: 60, priority: "high" },
  { minDays: 30, priority: "medium" },
  { minDays: 15, priority: "low" },
];

// < 15 días sin pagar: no es un problema todavía (ciclo de pago
// normal a proveedores), alertar antes sería puro ruido.
function priorityForDays(days: number): string | null {
  for (const { minDays, priority } of OVERDUE_THRESHOLDS) {
    if (days >= minDays) return priority;
  }
  return null;
}

export async function generateFinancialAlerts(
  supabase: SupabaseClient,
  organizationId: string
): Promise<{ created: number; updated: number; resolved: number }> {
  const { data: txs } = await supabase
    .from("transactions")
    .select("id, total, transaction_date, suppliers(name)")
    .eq("organization_id", organizationId)
    .eq("type", "expense");

  const { data: payments } = await supabase
    .from("payments")
    .select("transaction_id, amount")
    .eq("organization_id", organizationId);

  const paidByTx = new Map<string, number>();
  for (const p of payments ?? []) {
    paidByTx.set(p.transaction_id, (paidByTx.get(p.transaction_id) ?? 0) + (Number(p.amount) || 0));
  }

  const today = new Date();
  const fmt = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });
  const overdue: { txId: string; priority: string; message: string; supplierName: string }[] = [];

  for (const tx of txs ?? []) {
    const total = Number(tx.total) || 0;
    const paid = paidByTx.get(tx.id) ?? 0;
    const unpaid = total - paid;
    if (unpaid <= 0.01) continue;

    const txDate = new Date(`${tx.transaction_date}T00:00:00`);
    const days = Math.floor((today.getTime() - txDate.getTime()) / 86_400_000);
    const priority = priorityForDays(days);
    if (!priority) continue;

    const supplierField = tx.suppliers as unknown;
    const supplier = Array.isArray(supplierField) ? supplierField[0] : supplierField;
    const supplierName = (supplier as { name?: string } | null)?.name ?? "un proveedor";

    overdue.push({
      txId: tx.id,
      priority,
      message: `Tenés una deuda de ${fmt.format(unpaid)} con ${supplierName} desde hace ${days} días.`,
      supplierName,
    });
  }

  const { data: existingAlerts } = await supabase
    .from("alerts")
    .select("id, related_entity_id, priority, dismissed_at")
    .eq("organization_id", organizationId)
    .eq("type", "financiera");

  const existingByTx = new Map((existingAlerts ?? []).map((a) => [a.related_entity_id, a]));
  const stillOverdueIds = new Set(overdue.map((o) => o.txId));

  let created = 0;
  let updated = 0;
  let resolved = 0;

  // Se pagó (o dejó de estar vencida) — la alerta ya no aplica.
  for (const alert of existingAlerts ?? []) {
    if (alert.related_entity_id && !stillOverdueIds.has(alert.related_entity_id)) {
      // Bug real encontrado en la auditoría de "eliminar/reemplazar
      // datos" (ver README): este delete nunca chequeaba su propio
      // error. Con tasks.related_alert_id todavía en NO ACTION, una
      // alerta con una tarea vinculada nunca se borraba y quedaba
      // "activa" para siempre sin que nada lo avisara — la FK ya se
      // corrigió a SET NULL, pero el chequeo queda para no repetir
      // el patrón de tragarse errores en silencio.
      const { error } = await supabase.from("alerts").delete().eq("id", alert.id);
      if (error) {
        console.error(`No se pudo resolver la alerta ${alert.id}:`, error.message);
        continue;
      }
      resolved += 1;
    }
  }

  for (const o of overdue) {
    const existing = existingByTx.get(o.txId);
    if (!existing) {
      const { data: inserted } = await supabase
        .from("alerts")
        .insert({
          organization_id: organizationId,
          type: "financiera",
          priority: o.priority,
          message: o.message,
          related_entity_type: "transaction",
          related_entity_id: o.txId,
        })
        .select("id")
        .single();
      created += 1;

      if (inserted && o.priority === "critical") {
        await supabase.from("tasks").insert({
          organization_id: organizationId,
          title: `Pagar deuda vencida con ${o.supplierName}`,
          description: o.message,
          priority: "high",
          source: "alert",
          related_alert_id: inserted.id,
        });
      }
    } else if (existing.priority !== o.priority) {
      // Escaló (o des-escaló) de prioridad — se reactiva aunque el
      // usuario la haya descartado antes: la severidad cambió, amerita
      // renotificar.
      await supabase
        .from("alerts")
        .update({ priority: o.priority, message: o.message, dismissed_at: null })
        .eq("id", existing.id);
      updated += 1;
    } else {
      // Misma prioridad — solo refresca el texto (el monto pendiente
      // pudo variar por un pago parcial), nunca reabre un descarte.
      await supabase.from("alerts").update({ message: o.message }).eq("id", existing.id);
    }
  }

  return { created, updated, resolved };
}
