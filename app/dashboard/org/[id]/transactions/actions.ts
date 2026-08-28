"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyDeleteError } from "@/lib/supabase/errors";
import { calcularAjustes, type AjusteCalculado } from "@/lib/campaigns/engine";
import { cargarCampanasVigentes } from "@/lib/campaigns/load";
import { emitirTransaccion, consultarTransaccion } from "@/lib/sunat/directo";

/** IGV general del Perú. Un solo lugar para cuando cambie o cuando
 *  haya que hacerlo configurable por organización. */
const IGV = 0.18;

type LineaRPC = {
  product_id: string | null;
  description: string | null;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  discount_amount?: number;
  adjustments?: AjusteCalculado[];
};

export async function createTransaction(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const productIds = formData.getAll("product_id") as string[];
  const itemDescriptions = formData.getAll("item_description") as string[];
  const quantities = formData.getAll("quantity") as string[];
  const unitPrices = formData.getAll("unit_price") as string[];

  const esVenta = formData.get("type") === "income";
  // Los campos de venta sólo se muestran para ingresos (ver
  // NewTransactionForm), así que para un gasto llegan vacíos.
  const conIgv = formData.get("con_igv") === "1";
  const tasa = esVenta && conIgv ? IGV : 0;

  const fecha = formData.get("transaction_date") as string;
  const locationId = (formData.get("location_id") as string) || null;
  const codigo = ((formData.get("campaign_code") as string) || "").trim() || null;

  const items: LineaRPC[] = productIds.map((productId, i) => ({
    product_id: productId || null,
    description: itemDescriptions[i] || null,
    quantity: Number(quantities[i] || 0),
    unit_price: Number(unitPrices[i] || 0),
    tax_rate: tasa,
  }));

  // Bloque B: las campañas se aplican solas al cargar la venta. Sólo
  // para ingresos — a un gasto propio no le corresponde promoción.
  // El descuento se calcula sobre el precio de lista y el RPC recién
  // después saca el IGV de lo que queda (migración 0044b), que es el
  // orden estándar del rubro.
  let codigoUsado: string | null = null;

  if (esVenta) {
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
  }

  const { error } = await supabase.rpc("create_transaction", {
    org_id: orgId,
    p_type: formData.get("type") as string,
    p_customer_id: (formData.get("customer_id") as string) || null,
    p_supplier_id: (formData.get("supplier_id") as string) || null,
    p_transaction_date: fecha,
    p_description: (formData.get("description") as string) || null,
    p_items: items,
    // Paso 27: solo llega si la organización tiene sedes cargadas.
    p_location_id: locationId,
    // El precio del mostrador ya trae el IGV adentro; el RPC lo
    // desarma hacia atrás para desglosarlo (migración 0044b).
    p_is_tax_inclusive: true,
    p_payment_method: (formData.get("payment_method") as string) || null,
    p_document_type: (formData.get("document_type") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/transactions?error=` +
        encodeURIComponent(error.message)
    );
  }

  // El contador de usos se toca sólo si la venta entró: si el RPC
  // falló, el código no se gastó. Y se incrementa del lado de la base
  // porque dos cajas cobrando a la vez con el mismo código pisarían el
  // resultado si se leyera y escribiera desde acá.
  if (codigoUsado) {
    await supabase.rpc("registrar_uso_de_codigo", { org_id: orgId, p_code: codigoUsado });
  }

  revalidatePath(`/dashboard/org/${orgId}/transactions`);
}

export async function addPayment(
  orgId: string,
  txId: string,
  formData: FormData
) {
  const supabase = await createClient();

  const { error } = await supabase.from("payments").insert({
    organization_id: orgId,
    transaction_id: txId,
    amount: Number(formData.get("amount")),
    payment_date: formData.get("payment_date") as string,
    method: (formData.get("method") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/transactions/${txId}?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/transactions/${txId}`);
}

// Solo se editan campos seguros — description/transaction_date. El
// total y las líneas los calcula create_transaction atómicamente al
// crear; reabrir ese cálculo después de que puede haber pagos
// registrados es un problema de negocio aparte, fuera de esta tarea.
export async function updateTransaction(orgId: string, txId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("transactions")
    .update({
      description: (formData.get("description") as string) || null,
      transaction_date: formData.get("transaction_date") as string,
    })
    .eq("id", txId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/transactions/${txId}?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/transactions/${txId}`);
  redirect(`/dashboard/org/${orgId}/transactions/${txId}`);
}

export async function deleteTransaction(orgId: string, txId: string) {
  const supabase = await createClient();

  // transaction_items y payments se borran solos (on delete cascade).
  const { error } = await supabase.from("transactions").delete().eq("id", txId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/transactions/${txId}?error=` +
        encodeURIComponent(
          friendlyDeleteError(
            error,
            "tiene un movimiento de inventario vinculado — desvinculalo o borralo primero"
          )
        )
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/transactions`);
  redirect(`/dashboard/org/${orgId}/transactions`);
}

// Facturación electrónica SUNAT (docs/plan-facturacion-sunat.md,
// Día 6). Errores de emitirTransaccion/consultarTransaccion son
// mensajes ya pensados para mostrarse (credenciales faltantes, RUC
// del cliente inválido, etc.) — se redirige con el mensaje tal cual,
// no se pierde silencioso ni se degrada a un genérico.
export async function emitirComprobante(orgId: string, txId: string) {
  const supabase = await createClient();

  try {
    await emitirTransaccion(supabase, orgId, txId);
  } catch (e) {
    redirect(
      `/dashboard/org/${orgId}/transactions/${txId}?error=` +
        encodeURIComponent((e as Error).message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/transactions/${txId}`);
}

export async function consultarComprobante(orgId: string, txId: string) {
  const supabase = await createClient();

  try {
    await consultarTransaccion(supabase, orgId, txId);
  } catch (e) {
    redirect(
      `/dashboard/org/${orgId}/transactions/${txId}?error=` +
        encodeURIComponent((e as Error).message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/transactions/${txId}`);
}
