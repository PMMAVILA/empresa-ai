/**
 * Motor de campañas.
 *
 * Función pura a propósito: recibe el detalle de la venta y las
 * campañas ya cargadas, y devuelve los ajustes a aplicar. No toca la
 * base ni la red, así que se puede probar entera sin credenciales — y
 * es aritmética con reglas, que es exactamente lo que se rompe sin que
 * nadie se entere.
 *
 * Lo que devuelve entra tal cual en `transaction_item_adjustments`
 * (migración 0044a), con la campaña y el código que lo causaron: de ahí
 * sale poder responder cuánto costó y cuánto trajo cada campaña.
 */

export type TipoCampana = "percent" | "fixed_amount" | "fixed_price";

export interface Campana {
  id: string;
  name: string;
  kind: TipoCampana;
  /** percent: fracción (0.10 = 10%) · fixed_amount: dinero por unidad
   *  · fixed_price: precio unitario final. */
  value: number;
  starts_on?: string | null;
  ends_on?: string | null;
  /** ISO: 1 = lunes … 7 = domingo. Null/vacío = todos los días. */
  weekdays?: number[] | null;
  min_amount?: number | null;
  active?: boolean;
  /** Vacío = todas las sedes. */
  location_ids?: string[];
  /** Vacío = todo el catálogo. */
  product_ids?: string[];
  /** Códigos que la habilitan. Si tiene alguno, sin código no aplica. */
  codes?: { code: string; active?: boolean; max_uses?: number | null; used_count?: number }[];
}

export interface LineaVenta {
  /** Índice de la línea en la venta, para poder devolver el ajuste. */
  index: number;
  product_id?: string | null;
  quantity: number;
  unit_price: number;
}

export interface ContextoVenta {
  /** Fecha de la venta, YYYY-MM-DD. */
  fecha: string;
  location_id?: string | null;
  /** Código dictado por el cliente o el encargado, si hubo. */
  codigo?: string | null;
  lineas: LineaVenta[];
}

export interface AjusteCalculado {
  index: number;
  campaign_id: string;
  campaign_name: string;
  code_used: string | null;
  kind: "campaign";
  /** Rebaja total de la línea (no por unidad). Siempre ≥ 0. */
  amount: number;
}

/** Día ISO (1 = lunes … 7 = domingo) de una fecha YYYY-MM-DD.
 *  Se parsea a mano y no con `new Date(s)` porque eso interpreta la
 *  cadena como UTC y en Perú (UTC-5) devuelve el día anterior. */
export function diaIso(fecha: string): number {
  const [a, m, d] = fecha.split("-").map(Number);
  const dia = new Date(a, m - 1, d).getDay();
  return dia === 0 ? 7 : dia;
}

function vigente(c: Campana, fecha: string): boolean {
  if (c.active === false) return false;
  if (c.starts_on && fecha < c.starts_on) return false;
  if (c.ends_on && fecha > c.ends_on) return false;
  if (c.weekdays && c.weekdays.length > 0 && !c.weekdays.includes(diaIso(fecha))) return false;
  return true;
}

function codigoHabilita(c: Campana, codigo?: string | null): { ok: boolean; usado: string | null } {
  // Sin códigos definidos, la campaña es abierta: aplica sola.
  if (!c.codes || c.codes.length === 0) return { ok: true, usado: null };
  if (!codigo) return { ok: false, usado: null };

  const buscado = codigo.trim().toUpperCase();
  const encontrado = c.codes.find((k) => k.code.trim().toUpperCase() === buscado);
  if (!encontrado || encontrado.active === false) return { ok: false, usado: null };

  // Un código agotado deja de habilitar, aunque la campaña siga viva.
  if (
    encontrado.max_uses !== null &&
    encontrado.max_uses !== undefined &&
    (encontrado.used_count ?? 0) >= encontrado.max_uses
  ) {
    return { ok: false, usado: null };
  }
  return { ok: true, usado: encontrado.code };
}

function alcanza(c: Campana, linea: LineaVenta, locationId?: string | null): boolean {
  if (c.location_ids && c.location_ids.length > 0) {
    if (!locationId || !c.location_ids.includes(locationId)) return false;
  }
  if (c.product_ids && c.product_ids.length > 0) {
    if (!linea.product_id || !c.product_ids.includes(linea.product_id)) return false;
  }
  return true;
}

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Rebaja que produce una campaña sobre una línea, sin pasarse del importe. */
function rebaja(c: Campana, linea: LineaVenta): number {
  const bruto = linea.quantity * linea.unit_price;
  let monto: number;

  switch (c.kind) {
    case "percent":
      monto = bruto * c.value;
      break;
    case "fixed_amount":
      // Por unidad, para que "S/ 5 de descuento" no dependa de cuántas
      // se lleven.
      monto = c.value * linea.quantity;
      break;
    case "fixed_price": {
      // Un precio especial más alto que el actual no es un descuento:
      // no se sube el precio por una promoción.
      const diferencia = linea.unit_price - c.value;
      monto = diferencia > 0 ? diferencia * linea.quantity : 0;
      break;
    }
  }

  return redondear(Math.max(0, Math.min(monto, bruto)));
}

/**
 * Calcula los ajustes de una venta.
 *
 * Cuando más de una campaña alcanza la misma línea se aplica **una
 * sola: la que más rebaja**. Acumularlas puede llevar el precio a cero
 * con dos promociones inocentes, y "el mejor descuento gana" es lo que
 * la gente espera de un mostrador.
 */
export function calcularAjustes(
  contexto: ContextoVenta,
  campanas: Campana[]
): AjusteCalculado[] {
  const totalVenta = contexto.lineas.reduce((a, l) => a + l.quantity * l.unit_price, 0);

  const aplicables = campanas.filter((c) => {
    if (!vigente(c, contexto.fecha)) return false;
    if (c.min_amount != null && totalVenta < c.min_amount) return false;
    return codigoHabilita(c, contexto.codigo).ok;
  });

  const ajustes: AjusteCalculado[] = [];

  for (const linea of contexto.lineas) {
    let mejor: AjusteCalculado | null = null;

    for (const c of aplicables) {
      if (!alcanza(c, linea, contexto.location_id)) continue;
      const monto = rebaja(c, linea);
      if (monto <= 0) continue;
      if (!mejor || monto > mejor.amount) {
        mejor = {
          index: linea.index,
          campaign_id: c.id,
          campaign_name: c.name,
          code_used: codigoHabilita(c, contexto.codigo).usado,
          kind: "campaign",
          amount: monto,
        };
      }
    }

    if (mejor) ajustes.push(mejor);
  }

  return ajustes;
}
