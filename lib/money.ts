// La columna `transactions.currency` tiene default 'PEN' en el esquema
// (ver 0007_business_schema.sql) y los datos reales están en soles.
export const MONEDA_POR_DEFECTO = "PEN";

/**
 * Formatea un importe respetando la moneda de la transacción.
 *
 * Nunca redondea a entero: hay totales con céntimos en la base
 * (ej. 52.45) y perderlos en una app de contabilidad es un error, no
 * una simplificación visual.
 */
export function money(n: number, currency: string = MONEDA_POR_DEFECTO) {
  try {
    return new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    // Código de moneda desconocido: se muestra tal cual antes que romper.
    return `${currency} ${n.toFixed(2)}`;
  }
}

/**
 * Moneda a usar para un agregado. Si el conjunto mezcla monedas no hay
 * una suma válida que mostrar, así que se cae al default en vez de
 * inventar una conversión.
 */
export function monedaComun(
  filas: { currency?: string | null }[]
): string {
  const monedas = new Set(
    filas.map((f) => f.currency ?? MONEDA_POR_DEFECTO)
  );
  return monedas.size === 1 ? [...monedas][0] : MONEDA_POR_DEFECTO;
}

/** true si el conjunto mezcla monedas: la suma mostrada no es confiable. */
export function mezclaMonedas(filas: { currency?: string | null }[]) {
  return new Set(filas.map((f) => f.currency ?? MONEDA_POR_DEFECTO)).size > 1;
}
