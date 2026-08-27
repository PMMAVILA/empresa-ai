// Catálogos SUNAT que usa la emisión directa (docs/plan-facturacion-sunat.md,
// Día 1). No es la lista completa de cada catálogo — solo los valores
// que este sistema efectivamente produce o valida hoy. Se amplía
// cuando un caso real lo pida (ej. exportación, más unidades de
// medida), no antes.
//
// La identidad del cliente (Cat. 06) ya vive en el esquema como
// `customers.doc_type`/`transactions.customer_doc_type`
// (0052_comprobantes.sql) con nombres legibles ('dni', 'ruc', ...) en
// vez del código SUNAT crudo — este módulo traduce entre ambos en
// el borde con Greenter, sin duplicar la columna.

/** Espejo del check de customers.doc_type / transactions.customer_doc_type. */
export type TipoDocumentoCliente = "dni" | "ruc" | "ce" | "pasaporte" | "sin_documento";

/** Catálogo 06 SUNAT — código que Greenter espera, por cada doc_type del esquema. */
export const CATALOGO_06_POR_DOC_TYPE: Record<TipoDocumentoCliente, string> = {
  sin_documento: "0",
  dni: "1",
  ce: "4",
  ruc: "6",
  pasaporte: "7",
};

/** Catálogo 07 — tipo de afectación del IGV. */
export const TIPO_AFECTACION_IGV: Record<string, string> = {
  "10": "Gravado - operación onerosa",
  "20": "Exonerado - operación onerosa",
  "30": "Inafecto - operación onerosa",
};

/** Catálogo 51 — tipo de operación (subconjunto: ventas internas). */
export const TIPO_OPERACION: Record<string, string> = {
  "0101": "Venta interna",
};

/** Catálogo 03 — unidades de medida más comunes (UN/ECE rec 20). */
export const UNIDAD_MEDIDA: Record<string, string> = {
  NIU: "Unidad",
  KGM: "Kilogramo",
  LTR: "Litro",
  ZZ: "Servicio",
};

/**
 * Una factura exige RUC del cliente — SUNAT rechaza si no. Boletas
 * aceptan DNI, sin documento, u otros.
 */
export function documentoValidoParaFactura(docType: TipoDocumentoCliente): boolean {
  return docType === "ruc";
}

/**
 * Catálogo 09 — motivo de nota de crédito. Solo los más comunes; se
 * amplía cuando un caso real pida uno que no está acá (ver el mismo
 * criterio en services/greenter/src/NoteBuilder.php).
 */
export const MOTIVO_NOTA_CREDITO: Record<string, string> = {
  "01": "Anulación de la operación",
  "02": "Anulación por error en el RUC",
  "03": "Corrección por error en la descripción",
  "04": "Descuento global",
  "05": "Descuento por ítem",
  "06": "Devolución total",
  "07": "Devolución por ítem",
  "10": "Otros conceptos",
};

/** Catálogo 10 — motivo de nota de débito. */
export const MOTIVO_NOTA_DEBITO: Record<string, string> = {
  "01": "Intereses por mora",
  "02": "Aumento en el valor",
  "03": "Penalidades",
  "10": "Otros conceptos",
};

/**
 * Valida que los totales de un comprobante sean coherentes con sus
 * ítems, con la tolerancia de redondeo (1 céntimo) que SUNAT acepta.
 * No reemplaza la validación de SUNAT — evita mandar un comprobante
 * que sabemos que va a rebotar.
 */
export function totalesCoherentes(items: {
  subtotal: number;
  igv: number;
  total: number;
}[]): boolean {
  const TOLERANCIA = 0.01;
  const suma = (n: number[]) => n.reduce((a, b) => a + b, 0);
  const subtotal = suma(items.map((i) => i.subtotal));
  const igv = suma(items.map((i) => i.igv));
  const total = suma(items.map((i) => i.total));
  return Math.abs(subtotal + igv - total) <= TOLERANCIA;
}
