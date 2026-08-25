/**
 * Emisión electrónica ante SUNAT.
 *
 * Va contra un PSE (Nubefact) y no directo contra SUNAT a propósito.
 * Emitir directo exige certificado digital, firmar UBL 2.1 y hablar
 * SOAP con SUNAT; es meses de trabajo y una responsabilidad
 * regulatoria que no le corresponde a este producto. Todo el mercado
 * peruano —Bsale, Alegra, Contasis— pasa por un PSE.
 *
 * `armarPayload` es una función pura y se prueba sin red: es donde
 * están los errores que SUNAT rechaza días después.
 */
import {
  CODIGO_SUNAT_COMPROBANTE,
  CODIGO_SUNAT_DOC,
  importeEnLetras,
  type TipoComprobante,
  type TipoDoc,
} from "./documento";

export interface LineaComprobante {
  descripcion: string;
  cantidad: number;
  /** Precio con IGV incluido, que es como se carga en el mostrador. */
  precio_unitario: number;
  /** Base imponible de la línea, ya sin IGV y con el descuento aplicado. */
  subtotal: number;
  igv: number;
  descuento: number;
  unidad?: string | null;
  codigo?: string | null;
}

export interface Comprobante {
  tipo: TipoComprobante;
  serie: string;
  correlativo: number;
  fecha: string;
  moneda: string;

  cliente_tipo_doc: TipoDoc;
  cliente_numero_doc: string | null;
  cliente_nombre: string | null;
  cliente_direccion?: string | null;
  cliente_email?: string | null;

  subtotal: number;
  igv: number;
  total: number;
  descuento_total: number;

  lineas: LineaComprobante[];
  observaciones?: string | null;
}

export type ResultadoEmision =
  | {
      ok: true;
      estado: "aceptado";
      hash?: string | null;
      pdf_url?: string | null;
      xml_url?: string | null;
      cdr_url?: string | null;
      respuesta: unknown;
    }
  | { ok: false; estado: "rechazado" | "pendiente"; error: string; respuesta?: unknown };

/** IGV general. Mismo valor que usa el RPC de la venta. */
const TASA_IGV = 0.18;

/**
 * Arma el cuerpo que espera Nubefact.
 *
 * Función pura: entra el comprobante, sale el JSON. Los nombres de los
 * campos son los de su API, no los nuestros — traducirlos acá es
 * justamente el trabajo del adaptador.
 */
export function armarPayload(c: Comprobante): Record<string, unknown> {
  const codigoTipo = CODIGO_SUNAT_COMPROBANTE[c.tipo];
  if (!codigoTipo) {
    throw new Error(`${c.tipo} es un documento interno: no se envía a SUNAT.`);
  }

  const gravadas = Math.round(c.subtotal * 100) / 100;
  const igv = Math.round(c.igv * 100) / 100;

  return {
    operacion: "generar_comprobante",
    tipo_de_comprobante: codigoTipo,
    serie: c.serie.toUpperCase(),
    numero: c.correlativo,

    sunat_transaction: 1, // venta interna
    cliente_tipo_de_documento: CODIGO_SUNAT_DOC[c.cliente_tipo_doc],
    // SUNAT acepta boleta sin comprador: van en cero y vacío, no en
    // null, porque el proveedor rechaza el null.
    cliente_numero_de_documento: c.cliente_numero_doc ?? "",
    cliente_denominacion: c.cliente_nombre ?? "VARIOS",
    cliente_direccion: c.cliente_direccion ?? "",
    cliente_email: c.cliente_email ?? "",

    fecha_de_emision: c.fecha,
    moneda: c.moneda === "USD" ? 2 : 1,
    porcentaje_de_igv: TASA_IGV * 100,

    total_gravada: gravadas,
    total_igv: igv,
    total: Math.round(c.total * 100) / 100,
    descuento_global: Math.round(c.descuento_total * 100) / 100,

    // Obligatorio en el comprobante impreso.
    observaciones: [importeEnLetras(c.total), c.observaciones].filter(Boolean).join(" — "),

    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: false,
    formato_de_pdf: "TICKET",

    items: c.lineas.map((l) => ({
      unidad_de_medida: l.unidad ?? "NIU",
      codigo: l.codigo ?? "",
      descripcion: l.descripcion,
      cantidad: l.cantidad,
      // El proveedor quiere el valor unitario sin IGV y el precio
      // unitario con IGV. Se derivan del subtotal de la línea, que ya
      // tiene el descuento aplicado — usar el precio de lista acá
      // haría que los totales no cierren.
      valor_unitario: Math.round((l.subtotal / (l.cantidad || 1)) * 100) / 100,
      precio_unitario: Math.round(((l.subtotal + l.igv) / (l.cantidad || 1)) * 100) / 100,
      descuento: Math.round(l.descuento * 100) / 100,
      subtotal: Math.round(l.subtotal * 100) / 100,
      tipo_de_igv: 1, // gravado - operación onerosa
      igv: Math.round(l.igv * 100) / 100,
      total: Math.round((l.subtotal + l.igv) * 100) / 100,
    })),
  };
}

/** Suma de las líneas contra los totales del comprobante. Si no
 *  cierran, el proveedor lo rechaza con un mensaje críptico; es mejor
 *  detenerlo acá con uno legible. */
export function totalesCierran(c: Comprobante): string | null {
  const centavos = (n: number) => Math.round(n * 100);

  const sumaSub = c.lineas.reduce((a, l) => a + centavos(l.subtotal), 0);
  const sumaIgv = c.lineas.reduce((a, l) => a + centavos(l.igv), 0);

  // Un centavo de tolerancia por línea: cada una se redondea sola.
  const tolerancia = Math.max(1, c.lineas.length);

  if (Math.abs(sumaSub - centavos(c.subtotal)) > tolerancia) {
    return `La suma de las líneas (${(sumaSub / 100).toFixed(2)}) no coincide con el subtotal (${c.subtotal.toFixed(2)}).`;
  }
  if (Math.abs(sumaIgv - centavos(c.igv)) > tolerancia) {
    return `El IGV de las líneas (${(sumaIgv / 100).toFixed(2)}) no coincide con el del comprobante (${c.igv.toFixed(2)}).`;
  }
  if (Math.abs(centavos(c.subtotal) + centavos(c.igv) - centavos(c.total)) > tolerancia) {
    return "El subtotal más el IGV no da el total.";
  }
  return null;
}

export interface CredencialesEmisor {
  api_url: string;
  api_token: string;
  es_prueba?: boolean;
}

/**
 * Manda el comprobante.
 *
 * Las credenciales llegan por parámetro y no del entorno: cada empresa
 * se da de alta en su PSE con SU RUC y recibe SU clave. Una sola
 * credencial global emitiría todos los comprobantes de todos los
 * negocios a nombre del mismo contribuyente.
 *
 * Sin credenciales devuelve "pendiente" y no un error: la venta ya
 * ocurrió y la plata entró. Que falte configurar el emisor es un
 * problema de configuración, no de la venta, y el comprobante queda
 * en la cola para reintentarse.
 */
export async function emitir(
  c: Comprobante,
  credenciales: CredencialesEmisor | null
): Promise<ResultadoEmision> {
  const desbalance = totalesCierran(c);
  if (desbalance) {
    return { ok: false, estado: "rechazado", error: desbalance };
  }

  if (!credenciales?.api_url || !credenciales?.api_token) {
    return {
      ok: false,
      estado: "pendiente",
      error:
        "Esta organización todavía no tiene configurado su emisor electrónico. El comprobante queda pendiente de envío.",
    };
  }

  const url = credenciales.api_url;
  const token = credenciales.api_token;

  let payload: Record<string, unknown>;
  try {
    payload = armarPayload(c);
  } catch (e) {
    return {
      ok: false,
      estado: "rechazado",
      error: e instanceof Error ? e.message : "No se pudo armar el comprobante.",
    };
  }

  try {
    const respuesta = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Token token="${token}"`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      // Más generoso que la consulta de identidad: acá hay un trámite
      // real del otro lado.
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });

    const cuerpo = (await respuesta.json().catch(() => ({}))) as Record<string, unknown>;

    // Nubefact devuelve 200 con `errors` adentro cuando rechaza, así
    // que mirar sólo el código HTTP daría por aceptado un rechazo.
    const errores = cuerpo.errors;
    if (!respuesta.ok || errores) {
      const mensaje =
        typeof errores === "string"
          ? errores
          : Array.isArray(errores)
            ? errores.join(" ")
            : `El emisor respondió ${respuesta.status}.`;

      // Un problema de red o del proveedor deja el comprobante
      // pendiente (se reintenta); un rechazo de SUNAT es definitivo
      // hasta corregir los datos.
      return {
        ok: false,
        estado: respuesta.status >= 500 ? "pendiente" : "rechazado",
        error: mensaje,
        respuesta: cuerpo,
      };
    }

    return {
      ok: true,
      estado: "aceptado",
      hash: (cuerpo.cadena_para_codigo_qr as string) ?? (cuerpo.codigo_hash as string) ?? null,
      pdf_url: (cuerpo.enlace_del_pdf as string) ?? null,
      xml_url: (cuerpo.enlace_del_xml as string) ?? null,
      cdr_url: (cuerpo.enlace_del_cdr as string) ?? null,
      respuesta: cuerpo,
    };
  } catch (e) {
    const esTimeout = e instanceof Error && e.name === "TimeoutError";
    return {
      ok: false,
      estado: "pendiente",
      error: esTimeout
        ? "El emisor no respondió a tiempo. El comprobante queda pendiente y se puede reintentar."
        : "No se pudo contactar al emisor. El comprobante queda pendiente.",
    };
  }
}
