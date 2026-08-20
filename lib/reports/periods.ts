// Paso 19 (Reportes con storytelling, sección 23 de la especificación).
// Resuelve un tipo de período a un rango de fechas + el rango anterior
// de igual duración, para poder comparar ("tus ventas crecieron X%").
export type PeriodType = "daily" | "weekly" | "monthly" | "quarterly" | "annual" | "custom";

export interface PeriodRange {
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
  label: string;
}

const LABELS: Record<PeriodType, string> = {
  daily: "Reporte diario",
  weekly: "Reporte semanal",
  monthly: "Reporte mensual",
  quarterly: "Reporte trimestral",
  annual: "Reporte anual",
  custom: "Reporte personalizado",
};

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolvePeriodRange(
  type: PeriodType,
  customStart?: string | null,
  customEnd?: string | null
): PeriodRange {
  const today = new Date();
  const endOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  let start: Date;
  let end: Date;

  switch (type) {
    case "daily":
      start = new Date(endOfToday);
      end = new Date(endOfToday);
      break;
    case "weekly":
      end = new Date(endOfToday);
      start = new Date(endOfToday);
      start.setDate(start.getDate() - 6);
      break;
    case "monthly":
      start = new Date(today.getFullYear(), today.getMonth(), 1);
      end = new Date(endOfToday);
      break;
    case "quarterly":
      start = new Date(today.getFullYear(), today.getMonth() - 2, 1);
      end = new Date(endOfToday);
      break;
    case "annual":
      start = new Date(today.getFullYear(), 0, 1);
      end = new Date(endOfToday);
      break;
    case "custom":
      if (!customStart || !customEnd) {
        throw new Error("Un reporte personalizado necesita fecha de inicio y de fin");
      }
      start = new Date(`${customStart}T00:00:00`);
      end = new Date(`${customEnd}T00:00:00`);
      break;
  }

  // Rango anterior de igual duración, inmediatamente antes — para las
  // comparaciones "creció X%" de la narrativa.
  const durationMs = end.getTime() - start.getTime();
  const previousEnd = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const previousStart = new Date(previousEnd.getTime() - durationMs);

  return {
    start: toISODate(start),
    end: toISODate(end),
    previousStart: toISODate(previousStart),
    previousEnd: toISODate(previousEnd),
    label: LABELS[type],
  };
}

/**
 * Resuelve el período que viene en la URL, tolerando lo que llegue.
 *
 * Un `resolvePeriodRange("custom")` sin fechas tira una excepción — y
 * la URL la escribe cualquiera, así que acá "custom sin fechas" no es
 * un error sino el período por defecto. Un reporte no debe romperse
 * porque alguien borró un parámetro de la barra de direcciones.
 */
export function rangoDesdeParams(
  periodo?: string,
  desde?: string,
  hasta?: string,
  porDefecto: PeriodType = "monthly"
): PeriodRange {
  const tipo = (periodo ?? porDefecto) as PeriodType;

  if (tipo === "custom") {
    if (desde && hasta && desde <= hasta) {
      return resolvePeriodRange("custom", desde, hasta);
    }
    return resolvePeriodRange(porDefecto);
  }

  if (!LABELS[tipo]) return resolvePeriodRange(porDefecto);
  return resolvePeriodRange(tipo);
}
