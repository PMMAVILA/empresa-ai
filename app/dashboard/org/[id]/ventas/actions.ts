"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { calcularAjustes, type AjusteCalculado } from "@/lib/campaigns/engine";
import { cargarCampanasVigentes } from "@/lib/campaigns/load";
import {
  problemasDelComprobante,
  serieValida,
  TIPOS_COMPROBANTE,
  type TipoComprobante,
  type TipoDoc,
} from "@/lib/facturacion/documento";
import { emitir, type Comprobante } from "@/lib/facturacion/emisor";
import { credencialesDe } from "@/lib/facturacion/credenciales";

const IGV = 0.18;

const volver = (orgId: string, error?: string) =>
  `/dashboard/org/${orgId}/ventas${error ? `?error=${encodeURIComponent(error)}` : ""}`;

type LineaRPC = {
  product_id: string | null;
  description: string | null;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  discount_amount?: number;
  adjustments?: AjusteCalculado[];
};

/**
 * Registra la venta y emite su comprobante.
 *
 * El orden importa y no es negociable:
 *   1. Se valida el comprobante ANTES de tocar nada. Una factura sin
 *      RUC no puede llegar a consumir un correlativo — los números
 *      saltados hay que justificarlos ante SUNAT.
 *   2. Se toma el correlativo (atómico, en la base).
 *   3. Se graba la venta.
 *   4. Recién ahí se manda a SUNAT, y si eso falla la venta igual
 *      existe: la plata entró.
 */
export async function emitirVenta(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const tipo = (formData.get("document_type") as TipoComprobante) || "boleta";
  const definicion = TIPOS_COMPROBANTE.find((t) => t.valor === tipo);
  if (!definicion) redirect(volver(orgId, "Tipo de comprobante desconocido."));

  // ── Las líneas ────────────────────────────────────────────────
  const productIds = formData.getAll("product_id") as string[];
  const descripciones = formData.getAll("item_description") as string[];
  const cantidades = formData.getAll("quantity") as string[];
  const precios = formData.getAll("unit_price") as string[];

  const items: LineaRPC[] = productIds
    .map((productId, i) => ({
      product_id: productId || null,
      description: descripciones[i] || null,
      quantity: Number(cantidades[i] || 0),
      unit_price: Number(precios[i] || 0),
      tax_rate: IGV,
    }))
    .filter((l) => l.quantity > 0 && l.unit_price >= 0);

  if (items.length === 0) redirect(volver(orgId, "La venta no tiene ninguna línea con cantidad."));

  const fecha = (formData.get("transaction_date") as string) || new Date().toISOString().slice(0, 10);
  const locationId = (formData.get("location_id") as string) || null;
  const codigo = ((formData.get("campaign_code") as string) || "").trim() || null;

  // ── Campañas ──────────────────────────────────────────────────
  let codigoUsado: string | null = null;
  const campanas = await cargarCampanasVigentes(supabase, orgId, fecha);

  if (campanas.length > 0) {
    const ajustes = calcularAjustes(
      {
        fecha,
        location_id: locationId,
        codigo,
        lineas: items.map((it, index) => ({
          index,
          product_id: it.product_id,
          quantity: it.quantity,
          unit_price: it.unit_price,
        })),
      },
      campanas
    );

    for (const ajuste of ajustes) {
      items[ajuste.index].discount_amount = ajuste.amount;
      items[ajuste.index].adjustments = [ajuste];
      if (ajuste.code_used) codigoUsado = ajuste.code_used;
    }
  }

  // El total con IGV incluido es la suma de las líneas menos su
  // descuento: los precios del mostrador ya traen el impuesto.
  const total =
    Math.round(
      items.reduce((a, l) => a + (l.quantity * l.unit_price - (l.discount_amount ?? 0)), 0) * 100
    ) / 100;

  // ── El comprador ──────────────────────────────────────────────
  const comprador = {
    tipo_doc: ((formData.get("doc_type") as TipoDoc) || "sin_documento") as TipoDoc,
    numero_doc: ((formData.get("doc_number") as string) || "").trim() || null,
    nombre: ((formData.get("customer_name") as string) || "").trim() || null,
  };

  // Paso 1: validar antes de consumir numeración.
  const problemas = problemasDelComprobante(tipo, comprador, total);
  if (problemas.length > 0) redirect(volver(orgId, problemas.join(" ")));

  // ── Paso 2: el correlativo ────────────────────────────────────
  const serieId = (formData.get("serie_id") as string) || "";
  if (!serieId) {
    redirect(
      volver(
        orgId,
        `No hay una serie de ${definicion.label.toLowerCase()} configurada. Creala en la pestaña Series.`
      )
    );
  }

  const { data: serieFila } = await supabase
    .from("document_series")
    .select("serie, document_type")
    .eq("id", serieId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!serieFila || serieFila.document_type !== tipo) {
    redirect(volver(orgId, "La serie elegida no corresponde a este tipo de comprobante."));
  }
  if (!serieValida(tipo, serieFila.serie)) {
    redirect(
      volver(orgId, `La serie ${serieFila.serie} no tiene el formato que exige SUNAT para ${definicion.label.toLowerCase()}.`)
    );
  }

  const { data: correlativo, error: errNumero } = await supabase.rpc("siguiente_correlativo", {
    org_id: orgId,
    p_serie_id: serieId,
  });

  if (errNumero || !correlativo) {
    redirect(volver(orgId, errNumero?.message ?? "No se pudo tomar el número de comprobante."));
  }

  // ── Paso 3: la venta ──────────────────────────────────────────
  const { data: txId, error } = await supabase.rpc("create_transaction", {
    org_id: orgId,
    p_type: "income",
    p_customer_id: (formData.get("customer_id") as string) || null,
    p_supplier_id: null,
    p_transaction_date: fecha,
    p_description: (formData.get("description") as string) || "Venta",
    p_items: items,
    p_location_id: locationId,
    p_is_tax_inclusive: true,
    p_payment_method: (formData.get("payment_method") as string) || null,
    p_document_type: tipo,
    p_document_series: serieFila.serie,
    p_document_number: correlativo,
  });

  if (error || !txId) {
    // El correlativo ya se consumió. No se "devuelve": un número
    // saltado se justifica ante SUNAT con una comunicación de baja, y
    // reusarlo sería peor —dos comprobantes con el mismo número.
    redirect(
      volver(
        orgId,
        `${error?.message ?? "No se pudo registrar la venta."} El número ${serieFila.serie}-${correlativo} quedó sin usar.`
      )
    );
  }

  // Copia congelada del comprador y estado inicial de emisión.
  await supabase
    .from("transactions")
    .update({
      customer_doc_type: comprador.tipo_doc,
      customer_doc_number: comprador.numero_doc,
      customer_name: comprador.nombre,
      customer_address: ((formData.get("customer_address") as string) || "").trim() || null,
      emision_estado: definicion.electronico ? "pendiente" : "no_aplica",
    })
    .eq("id", txId)
    .eq("organization_id", orgId);

  if (codigoUsado) {
    await supabase.rpc("registrar_uso_de_codigo", { org_id: orgId, p_code: codigoUsado });
  }

  // ── Paso 4: SUNAT ─────────────────────────────────────────────
  if (definicion.electronico) {
    await enviarASunat(orgId, txId as string);
  }

  revalidatePath(`/dashboard/org/${orgId}/ventas`);
  redirect(`/dashboard/org/${orgId}/ventas/${txId}`);
}

/**
 * Manda (o reintenta) un comprobante ya registrado.
 *
 * Separado de la venta para que se pueda reintentar: si el proveedor
 * estaba caído, la venta existe y sólo falta el envío.
 */
export async function enviarASunat(orgId: string, txId: string) {
  const supabase = await createClient();

  const { data: tx } = await supabase
    .from("transactions")
    .select(
      "id, transaction_date, currency, subtotal, tax_total, discount_total, total, document_type, document_series, document_number, customer_doc_type, customer_doc_number, customer_name, customer_address, emision_estado, customers(email)"
    )
    .eq("id", txId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!tx) return { ok: false, error: "No se encontró el comprobante." };
  if (tx.emision_estado === "aceptado") {
    return { ok: false, error: "Este comprobante ya fue aceptado por SUNAT." };
  }

  const { data: lineas } = await supabase
    .from("transaction_items")
    .select("description, quantity, unit_price, subtotal, tax_amount, discount_amount, products(name, sku)")
    .eq("transaction_id", txId);

  const comprobante: Comprobante = {
    tipo: tx.document_type as TipoComprobante,
    serie: tx.document_series as string,
    correlativo: Number(tx.document_number),
    fecha: tx.transaction_date as string,
    moneda: (tx.currency as string) ?? "PEN",
    cliente_tipo_doc: (tx.customer_doc_type as TipoDoc) ?? "sin_documento",
    cliente_numero_doc: tx.customer_doc_number as string | null,
    cliente_nombre: tx.customer_name as string | null,
    cliente_direccion: tx.customer_address as string | null,
    cliente_email:
      (Array.isArray(tx.customers) ? tx.customers[0]?.email : (tx.customers as { email?: string } | null)?.email) ??
      null,
    subtotal: Number(tx.subtotal ?? 0),
    igv: Number(tx.tax_total ?? 0),
    total: Number(tx.total ?? 0),
    descuento_total: Number(tx.discount_total ?? 0),
    lineas: (lineas ?? []).map((l) => {
      const prod = Array.isArray(l.products) ? l.products[0] : l.products;
      return {
        descripcion: prod?.name ?? l.description ?? "Producto",
        codigo: prod?.sku ?? null,
        cantidad: Number(l.quantity),
        precio_unitario: Number(l.unit_price),
        subtotal: Number(l.subtotal ?? 0),
        igv: Number(l.tax_amount ?? 0),
        descuento: Number(l.discount_amount ?? 0),
      };
    }),
  };

  await supabase
    .from("transactions")
    .update({ emision_estado: "enviando" })
    .eq("id", txId)
    .eq("organization_id", orgId);

  // Las credenciales son de ESTA organización y se leen con service
  // role: la tabla no tiene policy de select, así que el token no
  // llega nunca al navegador. La pertenencia ya quedó verificada
  // arriba, cuando se leyó la transacción con RLS.
  const credenciales = await credencialesDe(orgId);
  const resultado = await emitir(comprobante, credenciales);

  await supabase
    .from("transactions")
    .update(
      resultado.ok
        ? {
            emision_estado: "aceptado",
            emision_proveedor: "nubefact",
            emision_at: new Date().toISOString(),
            emision_error: null,
            emision_respuesta: resultado.respuesta as never,
            cpe_hash: resultado.hash,
            cpe_pdf_url: resultado.pdf_url,
            cpe_xml_url: resultado.xml_url,
            cpe_cdr_url: resultado.cdr_url,
          }
        : {
            emision_estado: resultado.estado,
            emision_proveedor: "nubefact",
            emision_error: resultado.error,
            emision_respuesta: (resultado.respuesta ?? null) as never,
          }
    )
    .eq("id", txId)
    .eq("organization_id", orgId);

  revalidatePath(`/dashboard/org/${orgId}/ventas/${txId}`);
  return resultado.ok ? { ok: true } : { ok: false, error: resultado.error };
}

export async function reintentarEmision(orgId: string, txId: string) {
  const r = await enviarASunat(orgId, txId);
  if (!r.ok) {
    redirect(`/dashboard/org/${orgId}/ventas/${txId}?error=${encodeURIComponent(r.error ?? "")}`);
  }
  revalidatePath(`/dashboard/org/${orgId}/ventas/${txId}`);
}

export async function crearSerie(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const tipo = (formData.get("document_type") as TipoComprobante) || "boleta";
  const serie = ((formData.get("serie") as string) || "").trim().toUpperCase();

  if (!serieValida(tipo, serie)) {
    const def = TIPOS_COMPROBANTE.find((t) => t.valor === tipo);
    redirect(
      volver(
        orgId,
        `Una serie de ${def?.label.toLowerCase()} tiene que ser ${def?.prefijoSerie} más tres dígitos (por ejemplo ${def?.prefijoSerie}001).`
      )
    );
  }

  const desde = Number(formData.get("correlativo") ?? 0);

  const { error } = await supabase.from("document_series").insert({
    organization_id: orgId,
    document_type: tipo,
    serie,
    // Permite continuar una numeración que venía de otro sistema: se
    // carga el último emitido y el próximo sale correcto.
    correlativo: Number.isFinite(desde) && desde >= 0 ? Math.floor(desde) : 0,
    location_id: (formData.get("location_id") as string) || null,
  });

  if (error) {
    redirect(
      volver(
        orgId,
        error.code === "23505" ? `La serie ${serie} ya existe en este negocio.` : error.message
      )
    );
  }

  revalidatePath(volver(orgId));
}

/**
 * Manda el comprobante por correo.
 *
 * Sale desde la cuenta de Google de quien lo envía, que es la que ya
 * está conectada (ver /dashboard/integrations). Para un negocio chico
 * eso es lo correcto: el cliente recibe la boleta desde el correo del
 * negocio y no desde un remitente genérico que termina en spam.
 */
export async function enviarComprobantePorCorreo(
  orgId: string,
  txId: string,
  formData: FormData
) {
  const supabase = await createClient();
  const destino = ((formData.get("email") as string) || "").trim();

  const volverAca = (msg: string) =>
    `/dashboard/org/${orgId}/ventas/${txId}?error=${encodeURIComponent(msg)}`;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destino)) {
    redirect(volverAca("Ese correo no parece válido."));
  }

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) redirect("/auth/login");

  const [{ data: tx }, { data: organizacion }] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        "document_series, document_number, document_type, total, currency, transaction_date, customer_name, cpe_pdf_url"
      )
      .eq("id", txId)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase.from("organizations").select("name, razon_social").eq("id", orgId).maybeSingle(),
  ]);

  if (!tx) redirect(volverAca("No se encontró el comprobante."));

  const numero = `${tx.document_series}-${String(tx.document_number).padStart(8, "0")}`;
  const emisor = organizacion?.razon_social || organizacion?.name || "el negocio";

  // El enlace al PDF del proveedor cuando existe; si todavía no se
  // emitió, se manda el detalle igual — el cliente quiere su
  // comprobante ahora, no cuando SUNAT responda.
  const cuerpo = [
    `Hola${tx.customer_name ? ` ${tx.customer_name}` : ""},`,
    "",
    `Te enviamos tu comprobante ${numero} por ${new Intl.NumberFormat("es-PE", {
      style: "currency",
      currency: tx.currency ?? "PEN",
    }).format(Number(tx.total ?? 0))}, del ${tx.transaction_date}.`,
    tx.cpe_pdf_url ? "" : "",
    tx.cpe_pdf_url ? `Lo podés descargar acá: ${tx.cpe_pdf_url}` : "",
    "",
    `Gracias por tu compra.`,
    emisor,
  ]
    .filter((l) => l !== null && l !== undefined)
    .join("\n");

  const { getUserOAuthClient } = await import("@/lib/google");
  const auth = await getUserOAuthClient(supabase, userId);

  if (!auth) {
    redirect(
      volverAca(
        "Para enviar comprobantes por correo hay que conectar tu cuenta de Google en Preferencias."
      )
    );
  }

  const { google } = await import("googleapis");
  const gmail = google.gmail({ version: "v1", auth });

  // Los headers de un correo tienen que ser ASCII (RFC 2822); el
  // número de comprobante lo es, pero el nombre del negocio puede
  // tener acentos.
  const asunto = `Comprobante ${numero}`;
  const raw = Buffer.from(
    [
      `To: ${destino}`,
      `Subject: ${asunto}`,
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="UTF-8"',
      "",
      cuerpo,
    ].join("\r\n")
  )
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  try {
    await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
  } catch (e) {
    redirect(volverAca(e instanceof Error ? e.message : "No se pudo enviar el correo."));
  }

  revalidatePath(`/dashboard/org/${orgId}/ventas/${txId}`);
  redirect(`/dashboard/org/${orgId}/ventas/${txId}?enviado=${encodeURIComponent(destino)}`);
}
