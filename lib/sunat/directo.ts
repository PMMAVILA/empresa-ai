// Implementación de ComprobanteProvider contra el microservicio
// Greenter (docs/plan-facturacion-sunat.md, Día 3). Dos capas
// separadas a propósito:
//
//   1. transaccionAComprobante — mapeo puro, sin I/O, de una fila de
//      `transactions` + sus `transaction_items` a un `Comprobante`
//      (lib/sunat/provider.ts). Se prueba sin red ni base de datos.
//   2. DirectoProvider + emitirTransaccion — todo lo que sí toca
//      Supabase y el microservicio: cargar/descifrar credenciales,
//      llamar por HTTP, subir XML/CDR a Storage, actualizar la fila.
//
// Los nombres de los campos que salen de la base (emision_estado,
// customer_doc_type, cpe_*) son los de 0052_comprobantes.sql — no se
// inventan equivalentes propios (ver el comentario al inicio de
// lib/sunat/provider.ts).

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Comprobante,
  ComprobanteProvider,
  ComprobanteRef,
  EstadoEmision,
  ItemComprobante,
  ResultadoAnulacion,
  ResultadoEmision,
  TipoComprobante,
} from "./provider";
import type { TipoDocumentoCliente } from "./catalogos";
import { CATALOGO_06_POR_DOC_TYPE, totalesCoherentes, documentoValidoParaFactura } from "./catalogos";
import { descifrar, descifrarTexto, hexByteaABuffer, type ValorCifrado } from "./crypto";

// ── 1. Mapeo puro: transacción de la base → Comprobante ──────────

export interface ItemFuente {
  descripcion: string;
  cantidad: number;
  /** unit_price de transaction_items — sin IGV. */
  valorUnitario: number;
  subtotal: number;
  /** tax_amount de transaction_items. */
  igv: number;
  /** Catálogo 07 SUNAT — transaction_items.sunat_tipo_afectacion_igv. */
  tipoAfectacionIgv: string;
  /** Catálogo 03 SUNAT — resuelto desde products→units.sunat_codigo (default "NIU"). */
  unidadMedidaSunat: string;
  codigo?: string | null;
}

export interface TransaccionFuente {
  /** transactions.document_type — solo factura/boleta son comprobantes electrónicos. */
  tipo: string;
  /** transactions.document_series — debe venir de document_series (correlativo asignado). */
  serie: string | null;
  /** transactions.document_number. */
  numero: string | null;
  /** transactions.sunat_tipo_operacion. */
  tipoOperacion: string;
  /** transactions.transaction_date, formato YYYY-MM-DD. */
  fechaEmision: string;
  /** transactions.currency. */
  moneda: string;
  clienteTipoDocumento: string | null;
  clienteNumeroDocumento: string | null;
  clienteDenominacion: string | null;
  clienteDireccion?: string | null;
  clienteEmail?: string | null;
  /** transactions.subtotal — total gravado (asume todo gravado; ver nota abajo). */
  subtotal: number;
  /** transactions.tax_total. */
  totalIgv: number;
  /** transactions.total. */
  total: number;
  /** transactions.id — idempotencia ante SUNAT/Greenter. */
  codigoUnico: string;
  items: ItemFuente[];
}

const TIPOS_ELECTRONICOS: TipoComprobante[] = ["factura", "boleta"];

function redondear2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Traduce una transacción ya cargada (con sus ítems) a un
 * `Comprobante` listo para `ComprobanteProvider.emitir`. Tira un
 * error con un mensaje accionable ante cualquier dato faltante o
 * incoherente — mejor fallar acá, local, que gastar un intento real
 * contra SUNAT con un comprobante mal armado.
 */
export function transaccionAComprobante(tx: TransaccionFuente): Comprobante {
  if (!TIPOS_ELECTRONICOS.includes(tx.tipo as TipoComprobante)) {
    throw new Error(
      `"${tx.tipo}" no es un comprobante electrónico (solo factura/boleta pasan por SUNAT) — ` +
        `no llamar a emitirTransaccion para este document_type.`
    );
  }
  const tipo = tx.tipo as TipoComprobante;

  if (!tx.serie || !tx.numero) {
    throw new Error(
      "falta serie/número — hay que asignarlos con siguiente_correlativo() antes de emitir."
    );
  }
  const numero = Number(tx.numero);
  if (!Number.isInteger(numero) || numero <= 0) {
    throw new Error(`document_number "${tx.numero}" no es un correlativo válido`);
  }

  if (!tx.clienteTipoDocumento || !(tx.clienteTipoDocumento in CATALOGO_06_POR_DOC_TYPE)) {
    throw new Error(
      `tipo de documento del cliente inválido o ausente: "${tx.clienteTipoDocumento}"`
    );
  }
  const clienteTipoDocumento = tx.clienteTipoDocumento as TipoDocumentoCliente;
  if (tipo === "factura" && !documentoValidoParaFactura(clienteTipoDocumento)) {
    throw new Error("una factura exige RUC del cliente (customer_doc_type = 'ruc')");
  }
  if (!tx.clienteNumeroDocumento) {
    throw new Error("falta el número de documento del cliente");
  }
  if (!tx.clienteDenominacion) {
    throw new Error("falta la razón social/nombre del cliente");
  }

  if (tx.moneda !== "PEN" && tx.moneda !== "USD") {
    throw new Error(`moneda "${tx.moneda}" no soportada (solo PEN/USD)`);
  }

  if (tx.items.length === 0) {
    throw new Error("un comprobante necesita al menos un ítem");
  }

  const items: ItemComprobante[] = tx.items.map((item) => {
    const total = redondear2(item.subtotal + item.igv);
    const precioUnitario = item.cantidad > 0 ? redondear2(total / item.cantidad) : total;
    return {
      descripcion: item.descripcion,
      cantidad: item.cantidad,
      unidadMedidaSunat: item.unidadMedidaSunat,
      valorUnitario: item.valorUnitario,
      precioUnitario,
      subtotal: item.subtotal,
      tipoAfectacionIgv: item.tipoAfectacionIgv,
      igv: item.igv,
      total,
    };
  });

  if (!totalesCoherentes(items)) {
    throw new Error(
      "los totales de los ítems no cuadran con subtotal+igv — revisar antes de emitir " +
        "(SUNAT lo va a rechazar igual, pero local es gratis)."
    );
  }
  // totalesCoherentes valida cada ítem contra sí mismo — coherente
  // por construcción, ya que `total` sale de sumar subtotal+igv acá
  // mismo. Lo que hace falta además es que la cabecera de la
  // transacción (subtotal/totalIgv/total) cuadre con la suma real de
  // los ítems — un desfase ahí sí sería un bug real (ej. un ítem que
  // no se guardó, o un total editado a mano sin recalcular).
  const TOLERANCIA = 0.02;
  const sumaSubtotal = items.reduce((a, i) => a + i.subtotal, 0);
  const sumaIgv = items.reduce((a, i) => a + i.igv, 0);
  const sumaTotal = items.reduce((a, i) => a + i.total, 0);
  if (
    Math.abs(sumaSubtotal - tx.subtotal) > TOLERANCIA ||
    Math.abs(sumaIgv - tx.totalIgv) > TOLERANCIA ||
    Math.abs(sumaTotal - tx.total) > TOLERANCIA
  ) {
    throw new Error(
      `los totales de la transacción (subtotal ${tx.subtotal}, igv ${tx.totalIgv}, total ${tx.total}) ` +
        `no cuadran con la suma de sus ítems (subtotal ${sumaSubtotal}, igv ${sumaIgv}, total ${sumaTotal}).`
    );
  }

  return {
    tipo,
    serie: tx.serie,
    numero,
    tipoOperacion: tx.tipoOperacion || "0101",
    fechaEmision: tx.fechaEmision,
    moneda: tx.moneda,
    clienteTipoDocumento,
    clienteNumeroDocumento: tx.clienteNumeroDocumento,
    clienteDenominacion: tx.clienteDenominacion,
    clienteDireccion: tx.clienteDireccion ?? undefined,
    clienteEmail: tx.clienteEmail ?? undefined,
    totalGravada: tx.subtotal,
    totalIgv: tx.totalIgv,
    total: tx.total,
    items,
    codigoUnico: tx.codigoUnico,
  };
}

// ── 2. DirectoProvider — HTTP al microservicio ────────────────────

interface EmpresaEmisora {
  ruc: string;
  razonSocial: string;
  nombreComercial?: string | null;
  direccion?: string | null;
  ubigueo: string;
  departamento: string;
  provincia: string;
  distrito: string;
}

interface CredencialesDescifradas {
  ambiente: "beta" | "produccion";
  ruc: string;
  solUsuario: string;
  solClave: string;
  certificadoPfxBase64: string;
  certificadoClave: string;
}

async function llamarGreenter(ruta: string, body: unknown): Promise<Record<string, unknown>> {
  const url = process.env.GREENTER_SERVICE_URL;
  const token = process.env.GREENTER_SERVICE_TOKEN;
  if (!url || !token) {
    throw new Error(
      "GREENTER_SERVICE_URL / GREENTER_SERVICE_TOKEN no están configurados — " +
        "ver services/greenter/README.md."
    );
  }

  let res: Response;
  try {
    res = await fetch(`${url}${ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(
      `no se pudo contactar al microservicio Greenter (${url}${ruta}): ${(e as Error).message}`
    );
  }

  const texto = await res.text();
  if (!res.ok) {
    throw new Error(`microservicio Greenter respondió ${res.status}: ${texto.slice(0, 500)}`);
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error(`respuesta del microservicio no es JSON: ${texto.slice(0, 200)}`);
  }
}

function base64AUint8Array(b64: string | null | undefined): Uint8Array | undefined {
  if (!b64) return undefined;
  return new Uint8Array(Buffer.from(b64, "base64"));
}

function jsonAResultadoEmision(json: Record<string, unknown>): ResultadoEmision {
  return {
    estado: json.estado as EstadoEmision,
    respuesta: (json.respuesta as Record<string, unknown> | null) ?? undefined,
    error: (json.error as string | null) ?? undefined,
    hash: (json.hash as string | null) ?? undefined,
    xml: base64AUint8Array(json.xmlBase64 as string | null),
    cdr: base64AUint8Array(json.cdrBase64 as string | null),
  };
}

export class DirectoProvider implements ComprobanteProvider {
  constructor(private readonly supabase: SupabaseClient) {}

  async emitir(organizationId: string, comprobante: Comprobante): Promise<ResultadoEmision> {
    const [credenciales, empresa] = await Promise.all([
      this.cargarCredenciales(organizationId),
      this.cargarEmpresa(organizationId),
    ]);

    const json = await llamarGreenter("/emitir", {
      credenciales,
      empresa,
      comprobante: comprobanteAPayload(comprobante),
    });
    return jsonAResultadoEmision(json);
  }

  /**
   * Consulta el estado de una boleta emitida previamente (facturas se
   * resuelven síncrono en `emitir()`, no necesitan esto). Busca el
   * ticket que quedó guardado en `transactions.emision_respuesta`
   * cuando se emitió — sin eso no hay qué consultar.
   */
  async consultar(ref: ComprobanteRef): Promise<ResultadoEmision> {
    const { data: tx, error } = (await this.supabase
      .from("transactions")
      .select("id, emision_respuesta")
      .eq("organization_id", ref.organizationId)
      .eq("document_series", ref.serie)
      .eq("document_number", String(ref.numero))
      .maybeSingle()) as { data: any; error: { message: string } | null };

    if (error || !tx) {
      throw new Error(
        `no se encontró la transacción ${ref.serie}-${ref.numero}: ${error?.message ?? "sin datos"}`
      );
    }
    const ticket = tx.emision_respuesta?.ticket;
    if (!ticket) {
      throw new Error(
        `${ref.serie}-${ref.numero} no tiene un ticket guardado — ¿se emitió con emitir() primero?`
      );
    }

    const credenciales = await this.cargarCredenciales(ref.organizationId);
    const json = await llamarGreenter("/consultar-ticket", { credenciales, ticket });
    return jsonAResultadoEmision(json);
  }

  /**
   * Comunicación de baja — anula una factura/boleta ya aceptada por
   * SUNAT (para corregir el monto sin borrar el comprobante, usar una
   * nota de crédito en su lugar — ver `emitir()` con
   * `tipo: "nota_credito"`). Asíncrona: devuelve un ticket, se
   * resuelve con `consultarAnulacion()`.
   */
  async anular(ref: ComprobanteRef, motivo: string): Promise<ResultadoAnulacion> {
    const [credenciales, empresa] = await Promise.all([
      this.cargarCredenciales(ref.organizationId),
      this.cargarEmpresa(ref.organizationId),
    ]);

    const json = await llamarGreenter("/anular", {
      credenciales,
      empresa,
      tipoDocumento: ref.tipo,
      serie: ref.serie,
      numero: ref.numero,
      motivo,
    });

    const respuesta = json.respuesta as Record<string, unknown> | null | undefined;
    return {
      ticket: (respuesta?.ticket as string | undefined) ?? "",
      estado: json.estado as EstadoEmision,
      respuesta: respuesta ?? undefined,
    };
  }

  async consultarAnulacion(organizationId: string, ticket: string): Promise<ResultadoAnulacion> {
    const credenciales = await this.cargarCredenciales(organizationId);
    const json = await llamarGreenter("/consultar-ticket", { credenciales, ticket });
    return {
      ticket,
      estado: json.estado as EstadoEmision,
      respuesta: (json.respuesta as Record<string, unknown> | null) ?? undefined,
    };
  }

  private async cargarEmpresa(organizationId: string): Promise<EmpresaEmisora> {
    // Sin tipos generados de Supabase en este proyecto (ver
    // lib/ai/tools/transactions.ts para el mismo patrón) — `any` acá,
    // en el borde con el cliente, es la excepción; todo lo que sale
    // de esta función ya está tipado (EmpresaEmisora).
    const { data, error } = (await this.supabase
      .from("organizations")
      .select("ruc, razon_social, nombre_comercial, domicilio_fiscal, ubigueo, departamento, provincia, distrito")
      .eq("id", organizationId)
      .single()) as { data: any; error: { message: string } | null };

    if (error || !data) {
      throw new Error(`no se pudo cargar la organización emisora: ${error?.message ?? "sin datos"}`);
    }
    if (!data.ruc || !data.razon_social) {
      throw new Error(
        "la organización no tiene RUC/razón social configurados (update_organization_fiscal)."
      );
    }
    if (!data.ubigueo || !data.departamento || !data.provincia || !data.distrito) {
      throw new Error(
        "falta el ubigeo de la organización (ubigueo/departamento/provincia/distrito) — " +
          "requerido por SUNAT, no se puede emitir sin esto."
      );
    }

    return {
      ruc: data.ruc,
      razonSocial: data.razon_social,
      nombreComercial: data.nombre_comercial,
      direccion: data.domicilio_fiscal,
      ubigueo: data.ubigueo,
      departamento: data.departamento,
      provincia: data.provincia,
      distrito: data.distrito,
    };
  }

  private async cargarCredenciales(organizationId: string): Promise<CredencialesDescifradas> {
    // El RUC no vive en esta tabla (0055_sunat_directo_credenciales.sql:
    // "no se repite acá — ya vive en organizations.ruc") — se trae acá
    // con un join, porque SeeFactory::construir() (PHP) SÍ lo necesita
    // en `credenciales.ruc` para autenticar con SUNAT
    // (setClaveSOL($ruc, ...)), y esta función es la única que arma el
    // objeto `credenciales` que se manda a los cuatro endpoints
    // (/emitir, /consultar-ticket, /anular).
    const { data, error } = (await this.supabase
      .from("organization_sunat_credentials")
      .select(
        "ambiente, sol_usuario, sol_clave_cifrada, sol_clave_iv, sol_clave_tag, " +
          "certificado_pfx_cifrado, certificado_pfx_iv, certificado_pfx_tag, " +
          "certificado_clave_cifrada, certificado_clave_iv, certificado_clave_tag, " +
          "organizations(ruc)"
      )
      .eq("organization_id", organizationId)
      .maybeSingle()) as { data: any; error: { message: string } | null };

    if (error) throw new Error(`no se pudo cargar las credenciales SUNAT: ${error.message}`);
    if (!data) {
      throw new Error(
        "la organización no tiene credenciales SUNAT configuradas todavía " +
          "(falta el Día 6: UI de carga de certificado)."
      );
    }
    if (!data.certificado_pfx_cifrado || !data.certificado_clave_cifrada) {
      throw new Error("la organización no tiene certificado digital cargado todavía.");
    }
    const ruc = (Array.isArray(data.organizations) ? data.organizations[0] : data.organizations)?.ruc;
    if (!ruc) {
      throw new Error("la organización no tiene RUC configurado (pestaña Facturación → Datos fiscales).");
    }

    const valor = (cifrado: unknown, iv: unknown, tag: unknown): ValorCifrado => ({
      cifrado: hexByteaABuffer(cifrado as string),
      iv: hexByteaABuffer(iv as string),
      tag: hexByteaABuffer(tag as string),
    });

    return {
      ambiente: data.ambiente as "beta" | "produccion",
      ruc,
      solUsuario: data.sol_usuario,
      solClave: descifrarTexto(valor(data.sol_clave_cifrada, data.sol_clave_iv, data.sol_clave_tag)),
      certificadoPfxBase64: descifrar(
        valor(data.certificado_pfx_cifrado, data.certificado_pfx_iv, data.certificado_pfx_tag)
      ).toString("base64"),
      certificadoClave: descifrarTexto(
        valor(data.certificado_clave_cifrada, data.certificado_clave_iv, data.certificado_clave_tag)
      ),
    };
  }
}

/** Traduce el vocabulario TS (provider.ts) al contrato HTTP del microservicio (services/greenter/README.md). */
function comprobanteAPayload(c: Comprobante) {
  return {
    tipo: c.tipo,
    serie: c.serie,
    numero: c.numero,
    tipoOperacion: c.tipoOperacion,
    fechaEmision: c.fechaEmision,
    moneda: c.moneda,
    clienteTipoDocumentoSunat: CATALOGO_06_POR_DOC_TYPE[c.clienteTipoDocumento],
    clienteNumeroDocumento: c.clienteNumeroDocumento,
    clienteDenominacion: c.clienteDenominacion,
    clienteDireccion: c.clienteDireccion,
    clienteEmail: c.clienteEmail,
    totalGravada: c.totalGravada,
    totalExonerada: c.totalExonerada ?? 0,
    totalInafecta: c.totalInafecta ?? 0,
    totalIgv: c.totalIgv,
    total: c.total,
    codigoUnico: c.codigoUnico,
    documentoQueModificaTipo: c.documentoQueModificaTipo,
    documentoQueModificaSerie: c.documentoQueModificaSerie,
    documentoQueModificaNumero: c.documentoQueModificaNumero,
    motivo: c.motivo,
    items: c.items.map((i) => ({
      codigo: undefined,
      descripcion: i.descripcion,
      cantidad: i.cantidad,
      unidadMedidaSunat: i.unidadMedidaSunat,
      valorUnitario: i.valorUnitario,
      precioUnitario: i.precioUnitario,
      subtotal: i.subtotal,
      tipoAfectacionIgv: i.tipoAfectacionIgv,
      igv: i.igv,
      total: i.total,
    })),
  };
}

// ── 3. Orquestación: cargar transacción, emitir, guardar resultado ─

/**
 * Emite un comprobante para una transacción existente: carga la
 * transacción + sus ítems, arma el `Comprobante`, llama al
 * microservicio, sube XML/CDR a Storage y deja el resultado en la
 * fila (`emision_estado`, `cpe_*`). No asigna serie/número — eso es
 * responsabilidad de quien arma la venta (`siguiente_correlativo`),
 * antes de llegar acá.
 */
export async function emitirTransaccion(
  supabase: SupabaseClient,
  organizationId: string,
  transactionId: string
): Promise<ResultadoEmision> {
  // Sin tipos generados de Supabase en este proyecto — `any` en el
  // borde con el cliente (mismo patrón que lib/ai/tools/transactions.ts).
  const { data: tx, error: txError } = (await supabase
    .from("transactions")
    .select(
      "id, document_type, document_series, document_number, sunat_tipo_operacion, " +
        "transaction_date, currency, subtotal, tax_total, total, " +
        "customer_doc_type, customer_doc_number, customer_name, customer_address"
    )
    .eq("id", transactionId)
    .eq("organization_id", organizationId)
    .single()) as { data: any; error: { message: string } | null };

  if (txError || !tx) {
    throw new Error(`no se encontró la transacción ${transactionId}: ${txError?.message ?? ""}`);
  }

  const { data: items, error: itemsError } = (await supabase
    .from("transaction_items")
    .select(
      "description, quantity, unit_price, subtotal, tax_amount, sunat_tipo_afectacion_igv, " +
        "product_id, products(unit_id, units(sunat_codigo))"
    )
    .eq("transaction_id", transactionId)) as { data: any[] | null; error: { message: string } | null };

  if (itemsError) {
    throw new Error(`no se pudieron cargar los ítems de la transacción: ${itemsError.message}`);
  }

  const itemsFuente: ItemFuente[] = (items ?? []).map((item: any) => {
    // El join anidado vuelve como objeto o array de un elemento según
    // el driver — se cubre ambos casos en vez de asumir uno.
    const producto = Array.isArray(item.products) ? item.products[0] : item.products;
    const unidad = producto ? (Array.isArray(producto.units) ? producto.units[0] : producto.units) : null;
    return {
      descripcion: item.description ?? "",
      cantidad: Number(item.quantity),
      valorUnitario: Number(item.unit_price),
      subtotal: Number(item.subtotal),
      igv: Number(item.tax_amount ?? 0),
      tipoAfectacionIgv: item.sunat_tipo_afectacion_igv ?? "10",
      unidadMedidaSunat: unidad?.sunat_codigo ?? "NIU",
    };
  });

  const comprobante = transaccionAComprobante({
    tipo: tx.document_type,
    serie: tx.document_series,
    numero: tx.document_number,
    tipoOperacion: tx.sunat_tipo_operacion,
    fechaEmision: tx.transaction_date,
    moneda: tx.currency,
    clienteTipoDocumento: tx.customer_doc_type,
    clienteNumeroDocumento: tx.customer_doc_number,
    clienteDenominacion: tx.customer_name,
    clienteDireccion: tx.customer_address,
    subtotal: Number(tx.subtotal),
    totalIgv: Number(tx.tax_total),
    total: Number(tx.total),
    codigoUnico: tx.id,
    items: itemsFuente,
  });

  await supabase
    .from("transactions")
    .update({ emision_estado: "enviando", emision_proveedor: "directo" })
    .eq("id", transactionId);

  const provider = new DirectoProvider(supabase);
  let resultado: ResultadoEmision;
  try {
    resultado = await provider.emitir(organizationId, comprobante);
  } catch (e) {
    await supabase
      .from("transactions")
      .update({
        emision_estado: "rechazado",
        emision_error: (e as Error).message,
        emision_at: new Date().toISOString(),
      })
      .eq("id", transactionId);
    throw e;
  }

  const rutas = await subirArchivos(supabase, organizationId, transactionId, resultado);

  await supabase
    .from("transactions")
    .update({
      emision_estado: resultado.estado,
      emision_error: combinarError(resultado.error, rutas.avisos),
      emision_respuesta: resultado.respuesta ?? null,
      emision_at: new Date().toISOString(),
      cpe_hash: resultado.hash ?? null,
      cpe_xml_url: rutas.xml ?? null,
      cpe_cdr_url: rutas.cdr ?? null,
    })
    .eq("id", transactionId);

  return resultado;
}

/**
 * Consulta el estado de una boleta que quedó "pendiente" tras
 * emitirTransaccion() — el flujo asíncrono de resumen diario que
 * SUNAT exige para boletas. No hace nada para facturas: esas ya
 * resuelven síncrono en emitirTransaccion() y nunca quedan
 * "pendiente" salvo por una falla de red (reintentar con
 * emitirTransaccion de nuevo, no con esta función).
 */
export async function consultarTransaccion(
  supabase: SupabaseClient,
  organizationId: string,
  transactionId: string
): Promise<ResultadoEmision> {
  const { data: tx, error: txError } = (await supabase
    .from("transactions")
    .select("id, document_type, document_series, document_number, emision_estado")
    .eq("id", transactionId)
    .eq("organization_id", organizationId)
    .single()) as { data: any; error: { message: string } | null };

  if (txError || !tx) {
    throw new Error(`no se encontró la transacción ${transactionId}: ${txError?.message ?? ""}`);
  }
  if (tx.emision_estado !== "pendiente") {
    throw new Error(
      `la transacción está en estado "${tx.emision_estado}", no "pendiente" — nada que consultar.`
    );
  }

  const provider = new DirectoProvider(supabase);
  const resultado = await provider.consultar({
    organizationId,
    tipo: tx.document_type,
    serie: tx.document_series,
    numero: Number(tx.document_number),
  });

  const rutas = await subirArchivos(supabase, organizationId, transactionId, resultado);

  await supabase
    .from("transactions")
    .update({
      emision_estado: resultado.estado,
      emision_error: combinarError(resultado.error, rutas.avisos),
      // Mientras siga "pendiente" el ticket sigue viniendo en
      // resultado.respuesta (ver EmisionController::formatearEstadoTicket
      // en el microservicio) — nunca se pierde entre reintentos.
      emision_respuesta: resultado.respuesta ?? null,
      emision_at: new Date().toISOString(),
      cpe_hash: resultado.hash ?? null,
      ...(rutas.xml ? { cpe_xml_url: rutas.xml } : {}),
      ...(rutas.cdr ? { cpe_cdr_url: rutas.cdr } : {}),
    })
    .eq("id", transactionId);

  return resultado;
}

/** Junta el error de SUNAT (si lo hay) con los avisos de subirArchivos, sin perder ninguno. */
function combinarError(error: string | undefined, avisos: string[]): string | null {
  const partes = [error, ...avisos].filter((p): p is string => !!p);
  return partes.length > 0 ? partes.join(" · ") : null;
}

/**
 * Sube XML/CDR a Storage. Un fallo acá NO significa que SUNAT haya
 * rechazado el comprobante (son cosas independientes) — por eso no
 * cambia `estado` — pero silenciarlo del todo dejaba comprobantes
 * "aceptado" con el XML/CDR perdidos y ninguna señal de que pasó.
 * `avisos` se agrega a `emision_error` (aunque el estado sea
 * "aceptado") para que quede visible en el panel de la transacción.
 */
async function subirArchivos(
  supabase: SupabaseClient,
  organizationId: string,
  transactionId: string,
  resultado: ResultadoEmision
): Promise<{ xml?: string; cdr?: string; avisos: string[] }> {
  const rutas: { xml?: string; cdr?: string } = {};
  const avisos: string[] = [];

  if (resultado.xml) {
    const path = `${organizationId}/${transactionId}.xml`;
    const { error } = await supabase.storage
      .from("comprobantes")
      .upload(path, resultado.xml, { contentType: "application/xml", upsert: true });
    if (error) {
      console.error(`[sunat] no se pudo subir el XML de ${transactionId}:`, error.message);
      avisos.push(`no se pudo guardar el XML en Storage: ${error.message}`);
    } else {
      rutas.xml = path;
    }
  }

  if (resultado.cdr) {
    const path = `${organizationId}/${transactionId}-cdr.zip`;
    const { error } = await supabase.storage
      .from("comprobantes")
      .upload(path, resultado.cdr, { contentType: "application/zip", upsert: true });
    if (error) {
      console.error(`[sunat] no se pudo subir el CDR de ${transactionId}:`, error.message);
      avisos.push(`no se pudo guardar el CDR en Storage: ${error.message}`);
    } else {
      rutas.cdr = path;
    }
  }

  return { ...rutas, avisos };
}
