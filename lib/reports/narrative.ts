// Paso 19 (Reportes con storytelling, sección 23 de la especificación):
// "No mostrar solamente tablas" — arma la narrativa a partir de los
// números YA calculados (nunca le pasamos datos crudos al modelo para
// que "adivine"), con el mismo formato del ejemplo de la spec (resumen
// + Lo positivo + Atención + Recomendación). Instrucción explícita de
// no inventar cifras: con los datos reales de esta app (todavía
// escasos) el reporte tiene que poder decir "no hay datos suficientes"
// en vez de fabricar una tendencia.
import { callTextWithFailover } from "../ai/providers";
import type { PeriodMetrics } from "./metrics";

const SYSTEM_PROMPT = `Redactás reportes de negocio en español, para el dueño de un negocio chico en Perú (lenguaje simple, sin jerga financiera). Vas a recibir números YA calculados de un período y del período anterior — nunca inventes ni asumas un número que no esté en los datos que te pasan. Si un dato falta o no alcanza para comparar (ej. no hay período anterior, o los totales son cero), decilo explícitamente en vez de fabricar una tendencia.

Devolvé el reporte en este formato exacto (texto plano, sin markdown de encabezados tipo #):

Resumen: <un párrafo corto, en tono directo, con el dato más importante del período — sin ("+8%" inventado, calculá el % vos mismo con los números dados si aplica y podés hacerlo con precisión, o decí "sin datos comparables" si no se puede>

Lo positivo:
- <bullet>
- <bullet si corresponde>

Atención:
- <bullet>
- <bullet si corresponde>

Recomendación: <una o dos líneas, accionable, basada solo en lo que ves en los números>`;

function pctChange(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? "sin cambios" : "sin dato comparable (período anterior en cero)";
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const sign = pct >= 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

function fmt(n: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);
}

export async function generateNarrative(
  periodLabel: string,
  current: PeriodMetrics,
  previous: PeriodMetrics
): Promise<string> {
  const prompt = `Período: ${periodLabel} (${current.start} a ${current.end}). Período anterior de comparación: ${previous.start} a ${previous.end}.

Datos del período actual:
- Ingresos: ${fmt(current.incomeTotal)}
- Egresos: ${fmt(current.expenseTotal)}
- Utilidad: ${fmt(current.profit)}
- Cantidad de transacciones: ${current.transactionCount}
- Clientes distintos: ${current.totalCustomers}
- Clientes recurrentes (2+ compras en el período): ${current.recurringCustomers}

Datos del período anterior (para comparar):
- Ingresos: ${fmt(previous.incomeTotal)}
- Egresos: ${fmt(previous.expenseTotal)}
- Utilidad: ${fmt(previous.profit)}
- Cantidad de transacciones: ${previous.transactionCount}
- Clientes recurrentes: ${previous.recurringCustomers}

Variación de ingresos vs. período anterior: ${pctChange(current.incomeTotal, previous.incomeTotal)}
Variación de egresos vs. período anterior: ${pctChange(current.expenseTotal, previous.expenseTotal)}
Variación de utilidad vs. período anterior: ${pctChange(current.profit, previous.profit)}

Redactá el reporte con estos datos, siguiendo el formato indicado.`;

  return callTextWithFailover(SYSTEM_PROMPT, prompt);
}
