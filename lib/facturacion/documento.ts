/**
 * Reglas de los comprobantes de pago peruanos.
 *
 * Todo lo que decide si un comprobante está bien armado vive acá, sin
 * base de datos y sin red: validación de RUC y DNI, qué datos exige
 * cada tipo, la numeración y el importe en letras. Es exactamente el
 * tipo de código que falla en silencio —una factura sin RUC se emite
 * igual y el problema aparece cuando SUNAT la rechaza, días después—
 * así que se prueba entero.
 *
 * Los códigos son los del catálogo de SUNAT, no invenciones nuestras:
 * el proveedor de emisión los espera tal cual.
 */

/** Catálogo 06 de SUNAT: tipo de documento de identidad. */
export type TipoDoc = "dni" | "ruc" | "ce" | "pasaporte" | "sin_documento";

export const CODIGO_SUNAT_DOC: Record<TipoDoc, string> = {
  sin_documento: "0",
  dni: "1",
  ce: "4",
  ruc: "6",
  pasaporte: "7",
};

export const TIPOS_DOC: { valor: TipoDoc; label: string; digitos?: number }[] = [
  { valor: "dni", label: "DNI", digitos: 8 },
  { valor: "ruc", label: "RUC", digitos: 11 },
  { valor: "ce", label: "Carné de extranjería" },
  { valor: "pasaporte", label: "Pasaporte" },
  { valor: "sin_documento", label: "Sin documento" },
];

/** Catálogo 01 de SUNAT: tipo de comprobante. */
export type TipoComprobante = "factura" | "boleta" | "nota_venta" | "ticket";

export const CODIGO_SUNAT_COMPROBANTE: Partial<Record<TipoComprobante, string>> = {
  factura: "01",
  boleta: "03",
};

export const TIPOS_COMPROBANTE: {
  valor: TipoComprobante;
  label: string;
  /** Prefijo de serie que exige SUNAT para comprobantes electrónicos. */
  prefijoSerie: string;
  /** Si va a SUNAT. Nota de venta y ticket son documentos internos. */
  electronico: boolean;
  ayuda: string;
}[] = [
  {
    valor: "boleta",
    label: "Boleta de venta",
    prefijoSerie: "B",
    electronico: true,
    ayuda: "Para consumidor final. Con DNI si pasa de S/ 700.",
  },
  {
    valor: "factura",
    label: "Factura",
    prefijoSerie: "F",
    electronico: true,
    ayuda: "Para empresas. Exige RUC del comprador.",
  },
  {
    valor: "nota_venta",
    label: "Nota de venta",
    prefijoSerie: "NV",
    electronico: false,
    ayuda: "Documento interno, sin valor tributario.",
  },
  {
    valor: "ticket",
    label: "Ticket",
    prefijoSerie: "T",
    electronico: false,
    ayuda: "Comprobante simple de mostrador, sin valor tributario.",
  },
];

/**
 * Monto desde el cual una boleta necesita identificar al comprador.
 *
 * Está en el Reglamento de Comprobantes de Pago: por encima de este
 * importe la boleta tiene que consignar los datos del adquiriente. Va
 * como constante con nombre y no como un 700 suelto adentro de un if,
 * porque el día que cambie hay que poder encontrarlo.
 */
export const TOPE_BOLETA_SIN_DOCUMENTO = 700;

/**
 * Dígito verificador del RUC (módulo 11).
 *
 * Vale la pena validarlo acá y no dejárselo a SUNAT: un RUC mal
 * tipeado sale del sistema, va al proveedor de emisión, vuelve
 * rechazado, y para entonces el cliente ya se fue del mostrador.
 */
export function rucValido(ruc: string): boolean {
  const limpio = (ruc ?? "").trim();
  if (!/^\d{11}$/.test(limpio)) return false;

  // Los dos primeros dígitos son el tipo de contribuyente. Sólo
  // existen estos: 10 y 15 persona natural, 17 sucesión indivisa,
  // 20 persona jurídica. Un RUC que arranque con otra cosa está mal
  // aunque el dígito verificador cierre por casualidad.
  const tipo = limpio.slice(0, 2);
  if (!["10", "15", "17", "20"].includes(tipo)) return false;

  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, peso, i) => acc + peso * Number(limpio[i]), 0);

  const resto = 11 - (suma % 11);
  const esperado = resto === 10 ? 0 : resto === 11 ? 1 : resto;

  return esperado === Number(limpio[10]);
}

/** El DNI peruano no tiene dígito verificador dentro de los ocho
 *  números, así que lo único verificable es el formato. */
export function dniValido(dni: string): boolean {
  return /^\d{8}$/.test((dni ?? "").trim());
}

export function documentoValido(tipo: TipoDoc, numero: string): boolean {
  const limpio = (numero ?? "").trim();
  switch (tipo) {
    case "ruc":
      return rucValido(limpio);
    case "dni":
      return dniValido(limpio);
    case "ce":
      return /^[0-9A-Za-z]{6,12}$/.test(limpio);
    case "pasaporte":
      return /^[0-9A-Za-z]{5,15}$/.test(limpio);
    case "sin_documento":
      return true;
  }
}

export interface Comprador {
  tipo_doc: TipoDoc;
  numero_doc?: string | null;
  nombre?: string | null;
}

/**
 * Qué le falta al comprobante para poder emitirse.
 *
 * Devuelve la lista de problemas, no un booleano: quien está en el
 * mostrador necesita saber *qué* corregir, y con un `false` hay que
 * adivinarlo.
 */
export function problemasDelComprobante(
  tipo: TipoComprobante,
  comprador: Comprador,
  total: number
): string[] {
  const problemas: string[] = [];
  const numero = (comprador.numero_doc ?? "").trim();
  const nombre = (comprador.nombre ?? "").trim();

  if (tipo === "factura") {
    if (comprador.tipo_doc !== "ruc") {
      problemas.push("Una factura sólo se puede emitir con RUC. Para consumidor final, usá boleta.");
    } else if (!rucValido(numero)) {
      problemas.push(
        numero
          ? `El RUC ${numero} no es válido — revisá el número.`
          : "Falta el RUC del comprador."
      );
    }
    if (!nombre) problemas.push("Falta la razón social del comprador.");
  }

  if (tipo === "boleta") {
    // Por debajo del tope la boleta puede ir sin comprador; por
    // encima, el reglamento exige identificarlo.
    if (total > TOPE_BOLETA_SIN_DOCUMENTO) {
      if (comprador.tipo_doc === "sin_documento" || !numero) {
        problemas.push(
          `Una boleta de más de S/ ${TOPE_BOLETA_SIN_DOCUMENTO} tiene que identificar al comprador (DNI, carné o pasaporte).`
        );
      }
      if (!nombre) problemas.push("Falta el nombre del comprador.");
    }
    if (comprador.tipo_doc === "ruc") {
      problemas.push("Con RUC corresponde emitir factura, no boleta.");
    }
  }

  // Vale para cualquier tipo: si se cargó un documento, tiene que
  // estar bien escrito.
  if (numero && !documentoValido(comprador.tipo_doc, numero)) {
    const label = TIPOS_DOC.find((t) => t.valor === comprador.tipo_doc)?.label ?? "documento";
    problemas.push(`El ${label} "${numero}" no tiene un formato válido.`);
  }

  if (!(total > 0)) problemas.push("El comprobante no puede tener importe cero.");

  return problemas;
}

/** "B001-00000123". El correlativo va con ocho dígitos, que es el
 *  formato que espera SUNAT y el que la gente reconoce. */
export function numeroFormateado(serie: string, correlativo: number): string {
  return `${serie}-${String(correlativo).padStart(8, "0")}`;
}

/** Serie por defecto para un tipo de comprobante: el prefijo que
 *  exige SUNAT más tres dígitos. La primera de cada tipo es 001. */
export function serieSugerida(tipo: TipoComprobante, indice = 1): string {
  const prefijo = TIPOS_COMPROBANTE.find((t) => t.valor === tipo)?.prefijoSerie ?? "B";
  return `${prefijo}${String(indice).padStart(3, "0")}`;
}

/** Una serie válida es el prefijo del tipo más tres dígitos: B001,
 *  F002. Es lo que SUNAT rechaza si está mal, y se rechaza tarde. */
export function serieValida(tipo: TipoComprobante, serie: string): boolean {
  const prefijo = TIPOS_COMPROBANTE.find((t) => t.valor === tipo)?.prefijoSerie;
  if (!prefijo) return false;
  return new RegExp(`^${prefijo}\\d{3}$`).test((serie ?? "").trim().toUpperCase());
}

// ── Importe en letras ────────────────────────────────────────────
//
// Obligatorio en todo comprobante peruano ("SON: CIENTO VEINTE CON
// 50/100 SOLES"). Se escribe a mano porque las librerías que hacen
// esto traen el español de España —"veintiuno" contra "veintiún",
// "cien" contra "ciento"— y acá el texto va impreso en un documento
// tributario.

const UNIDADES = [
  "", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE",
  "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE",
  "DIECIOCHO", "DIECINUEVE", "VEINTE",
];

const DECENAS = [
  "", "", "VEINTE", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA",
  "OCHENTA", "NOVENTA",
];

const CENTENAS = [
  "", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS",
  "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS",
];

function menorAMil(n: number): string {
  if (n === 0) return "";
  if (n <= 20) return UNIDADES[n];

  if (n < 100) {
    const d = Math.floor(n / 10);
    const u = n % 10;
    // Del 21 al 29 va todo junto y con acento en el 22, 23 y 26.
    if (d === 2) {
      const especiales: Record<number, string> = { 2: "VEINTIDÓS", 3: "VEINTITRÉS", 6: "VEINTISÉIS" };
      return especiales[u] ?? `VEINTI${UNIDADES[u]}`;
    }
    return u === 0 ? DECENAS[d] : `${DECENAS[d]} Y ${UNIDADES[u]}`;
  }

  // "CIEN" sólo cuando es exactamente cien; si le sigue algo es
  // "CIENTO".
  if (n === 100) return "CIEN";

  const c = Math.floor(n / 100);
  const resto = n % 100;
  return resto === 0 ? CENTENAS[c] : `${CENTENAS[c]} ${menorAMil(resto)}`;
}

/**
 * Apócope de "uno" cuando le sigue un sustantivo: veintiún mil,
 * treinta y un millones. Sin esto sale "veintiuno mil", que es lo
 * primero que salta a la vista en un comprobante impreso.
 *
 * "VEINTIUNO" lleva tilde al apocoparse porque el acento queda en la
 * última sílaba; "TREINTA Y UNO" no, porque son palabras separadas.
 */
function apocopar(texto: string): string {
  if (texto === "UNO") return "UN";
  if (texto.endsWith("VEINTIUNO")) return texto.replace(/VEINTIUNO$/, "VEINTIÚN");
  return texto.replace(/ UNO$/, " UN");
}

function enLetrasEntero(n: number): string {
  if (n === 0) return "CERO";

  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;

  const partes: string[] = [];

  if (millones > 0) {
    partes.push(millones === 1 ? "UN MILLÓN" : `${apocopar(menorAMil(millones))} MILLONES`);
  }
  if (miles > 0) {
    // "MIL" solo, no "UN MIL".
    partes.push(miles === 1 ? "MIL" : `${apocopar(menorAMil(miles))} MIL`);
  }
  if (resto > 0) partes.push(menorAMil(resto));

  return partes.join(" ");
}

/**
 * El importe como se imprime en el comprobante.
 *
 * Los centavos van como fracción sobre cien, que es la convención:
 * "SON: CIENTO VEINTE CON 50/100 SOLES".
 */
export function importeEnLetras(monto: number, moneda = "SOLES"): string {
  const seguro = Number.isFinite(monto) ? Math.abs(monto) : 0;
  // Se redondea antes de partir: 120.999 tiene que dar 121 con 00, no
  // 120 con 100.
  const centavosTotales = Math.round(seguro * 100);
  const entero = Math.floor(centavosTotales / 100);
  const centavos = centavosTotales % 100;

  return `SON: ${enLetrasEntero(entero)} CON ${String(centavos).padStart(2, "0")}/100 ${moneda}`;
}
