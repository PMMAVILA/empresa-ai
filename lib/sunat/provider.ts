// Contrato de emisión de comprobantes electrónicos (SUNAT), en el
// mismo espíritu que lib/ai/provider.ts: una interfaz estable para que
// el resto del sistema (transacciones, UI, agente) no dependa de con
// quién se está hablando en realidad. Hoy hay un solo implementador
// previsto (lib/sunat/directo.ts, motor Greenter — ver
// docs/plan-facturacion-sunat.md).
//
// Los nombres de campo espejan el esquema ya existente
// (0052_comprobantes.sql: customers.doc_type, transactions.emision_*,
// cpe_*) en vez de inventar equivalentes propios — un solo vocabulario
// para "estado de un comprobante" en toda la base de código.

import type { TipoDocumentoCliente } from "./catalogos";

export type TipoComprobante = "factura" | "boleta" | "nota_credito" | "nota_debito";

/** Espejo exacto del check de transactions.emision_estado. */
export type EstadoEmision =
  | "no_aplica"
  | "pendiente"
  | "enviando"
  | "aceptado"
  | "rechazado"
  | "anulado";

export interface ItemComprobante {
  descripcion: string;
  cantidad: number;
  unidadMedidaSunat: string; // Catálogo 03 (ej. "NIU")
  valorUnitario: number; // sin IGV
  precioUnitario: number; // con IGV
  subtotal: number;
  tipoAfectacionIgv: string; // Catálogo 07 (ej. "10")
  igv: number;
  total: number;
}

export interface Comprobante {
  tipo: TipoComprobante;
  serie: string;
  numero: number;
  tipoOperacion: string; // Catálogo 51 (ej. "0101")
  fechaEmision: string; // YYYY-MM-DD
  moneda: "PEN" | "USD";

  clienteTipoDocumento: TipoDocumentoCliente;
  clienteNumeroDocumento: string;
  clienteDenominacion: string;
  clienteDireccion?: string;
  clienteEmail?: string;

  totalGravada: number;
  totalExonerada?: number;
  totalInafecta?: number;
  totalIgv: number;
  total: number;

  items: ItemComprobante[];

  /** Idempotencia: mismo valor = mismo comprobante, no se duplica. */
  codigoUnico: string;

  /** Solo para nota_credito / nota_debito. */
  documentoQueModificaTipo?: TipoComprobante;
  documentoQueModificaSerie?: string;
  documentoQueModificaNumero?: number;
  motivo?: string;
}

export interface ComprobanteRef {
  organizationId: string;
  tipo: TipoComprobante;
  serie: string;
  numero: number;
}

export interface ResultadoEmision {
  estado: EstadoEmision;
  /** Código y descripción que devuelve SUNAT — se guardan tal cual en transactions.emision_respuesta. */
  respuesta?: Record<string, unknown>;
  error?: string;
  hash?: string; // cpe_hash
  xml?: Uint8Array; // sube a Storage, la URL resultante va en cpe_xml_url
  cdr?: Uint8Array; // cpe_cdr_url
  pdf?: Uint8Array; // cpe_pdf_url
}

export interface ResultadoAnulacion {
  ticket: string;
  estado: EstadoEmision;
  respuesta?: Record<string, unknown>;
}

export interface ComprobanteProvider {
  emitir(organizationId: string, comprobante: Comprobante): Promise<ResultadoEmision>;
  consultar(ref: ComprobanteRef): Promise<ResultadoEmision>;
  anular(ref: ComprobanteRef, motivo: string): Promise<ResultadoAnulacion>;
  consultarAnulacion(organizationId: string, ticket: string): Promise<ResultadoAnulacion>;
}
