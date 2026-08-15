// Paso 15 (Detección de duplicidad, sección 15 de la especificación).
// Módulo plano (sin "use server") porque se usa tanto desde Server
// Actions (documents/actions.ts, en el POST de confirmar/crear) como
// desde el Server Component de la lista de documentos (en el GET, para
// recalcular candidatos al volver de un redirect con
// ?possible_duplicate=) — mismo criterio de capas que lib/supabase/errors.ts.
//
// Fuera de alcance acá: "similitud semántica" (un criterio de matching
// que pide la spec) depende de embeddings, todavía no construidos
// (Paso 16). Cuando exista esa infraestructura, el punto de extensión
// natural es sumar un criterio más a findDuplicateCandidateTransactions
// (o a un scoring combinado) — no reemplaza los criterios exactos de
// acá, los complementa.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExtractedDocumentData } from "@/lib/ai/vision";

export const DUPLICATE_DATE_WINDOW_DAYS = 3;
export const DUPLICATE_AMOUNT_TOLERANCE = 0.01;

export interface DuplicateCandidateTransaction {
  id: string;
  transaction_date: string;
  total: number;
  description: string | null;
  document_number: string | null;
}

type DocumentProviderInfo = {
  provider: string;
  provider_tax_id: string | null;
  extracted_data: ExtractedDocumentData | null;
};

// Solo lectura — busca un proveedor existente por nombre
// (case-insensitive, mismo patrón que lib/ai/tools/suppliers.ts) sin
// crear nada. Es la única variante segura de llamar desde un Server
// Component (GET): el Server Component nunca debe escribir.
export async function findSupplierIdByName(
  supabase: SupabaseClient,
  orgId: string,
  providerName: string
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("suppliers")
    .select("id")
    .eq("organization_id", orgId)
    .ilike("name", providerName)
    .limit(1);

  return existing && existing.length > 0 ? existing[0].id : null;
}

// Solo lectura — busca por RUC/DNI exacto. Más confiable que el
// nombre: el OCR puede transcribir el mismo nombre con variaciones
// mínimas (espacios, guiones) entre corridas de la misma imagen —
// caso real encontrado en producción (misma factura, "LOS POZOS
// MAVILA" vs "LOS POZOS - MAVILA" en dos lecturas), que terminó
// creando proveedores duplicados con el mismo RUC. El RUC no tiene
// esa ambigüedad.
export async function findSupplierIdByTaxId(
  supabase: SupabaseClient,
  orgId: string,
  taxId: string
): Promise<string | null> {
  const { data: existing } = await supabase
    .from("suppliers")
    .select("id")
    .eq("organization_id", orgId)
    .eq("tax_id", taxId)
    .limit(1);

  return existing && existing.length > 0 ? existing[0].id : null;
}

// Solo lectura — RUC primero (si el documento lo trae), nombre como
// respaldo. Punto de entrada único para resolver "qué proveedor es
// este", usado tanto acá como desde el Server Component.
export async function findSupplierId(
  supabase: SupabaseClient,
  orgId: string,
  info: { provider: string; provider_tax_id?: string | null }
): Promise<string | null> {
  if (info.provider_tax_id) {
    const byTaxId = await findSupplierIdByTaxId(supabase, orgId, info.provider_tax_id);
    if (byTaxId) return byTaxId;
  }
  return findSupplierIdByName(supabase, orgId, info.provider);
}

// Busca un proveedor existente (RUC primero, nombre como respaldo);
// si no existe lo crea, completando teléfono/email/dirección desde
// extracted_data cuando el OCR los pudo leer. Reemplaza la lógica que
// antes vivía duplicada dentro de createSupplierFromDocument. Escribe
// (insert) — solo se debe llamar desde una Server Action (POST), nunca
// desde el render.
export async function resolveOrCreateSupplierId(
  supabase: SupabaseClient,
  orgId: string,
  doc: DocumentProviderInfo
): Promise<{ id: string; created: boolean }> {
  const existingId = await findSupplierId(supabase, orgId, {
    provider: doc.provider,
    provider_tax_id: doc.provider_tax_id,
  });

  if (existingId) {
    return { id: existingId, created: false };
  }

  const extracted = doc.extracted_data;

  const { data: inserted, error } = await supabase
    .from("suppliers")
    .insert({
      organization_id: orgId,
      name: doc.provider,
      tax_id: doc.provider_tax_id,
      phone: extracted?.provider_phone ?? null,
      email: extracted?.provider_email ?? null,
      address: extracted?.provider_address ?? null,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    throw new Error(error?.message ?? "No se pudo crear el proveedor");
  }

  return { id: inserted.id, created: true };
}

// Señal de duplicado independiente del OCR: si es literalmente el
// mismo archivo (mismo file_hash, byte a byte — ej. el usuario subió
// la misma foto dos veces) y esa otra copia ya generó/está vinculada
// a una transacción, esa transacción es candidata sin importar cómo
// haya leído el proveedor esta vez. Necesaria porque el OCR no es
// determinístico: la misma imagen puede transcribir el nombre del
// proveedor con variaciones mínimas (espacios, guiones) entre
// corridas, y esa variación por sí sola no debería tapar un duplicado
// real — a diferencia del match por nombre, acá no hay ambigüedad
// posible.
export async function findDuplicateCandidateBySameFile(
  supabase: SupabaseClient,
  params: { organizationId: string; fileHash: string | null; excludeDocumentId: string }
): Promise<DuplicateCandidateTransaction[]> {
  if (!params.fileHash) return [];

  const { data: sameFileDocs } = await supabase
    .from("documents")
    .select("linked_entity_id")
    .eq("organization_id", params.organizationId)
    .eq("file_hash", params.fileHash)
    .eq("linked_entity_type", "transaction")
    .not("linked_entity_id", "is", null)
    .neq("id", params.excludeDocumentId);

  const txIds = [...new Set((sameFileDocs ?? []).map((d) => d.linked_entity_id).filter((id): id is string => !!id))];
  if (txIds.length === 0) return [];

  const { data: txs } = await supabase
    .from("transactions")
    .select("id, transaction_date, total, description, document_number")
    .eq("organization_id", params.organizationId)
    .in("id", txIds);

  return txs ?? [];
}

// Combina los dos criterios (mismo archivo + proveedor/monto/fecha)
// sin repetir transacciones.
export function mergeDuplicateCandidates(
  ...lists: DuplicateCandidateTransaction[][]
): DuplicateCandidateTransaction[] {
  const seen = new Map<string, DuplicateCandidateTransaction>();
  for (const list of lists) {
    for (const c of list) seen.set(c.id, c);
  }
  return [...seen.values()];
}

// Candidatos a "posible duplicado": mismo proveedor, gasto, monto
// dentro de ±0.01 (match casi exacto — un rango más amplio genera
// falsos positivos que entrenan al usuario a ignorar el aviso) y
// fecha dentro de ±3 días (cubre la diferencia típica entre la fecha
// de emisión impresa y el día en que se carga a mano o se sube la
// foto). Excluye transacciones que ya tienen un documento vinculado
// — esas ya están resueltas, no son candidatas. Sin fecha de emisión
// no hay ventana confiable que aplicar, así que devuelve directo [].
export async function findDuplicateCandidateTransactions(
  supabase: SupabaseClient,
  params: {
    organizationId: string;
    supplierId: string;
    total: number;
    transactionDate: string | null;
  }
): Promise<DuplicateCandidateTransaction[]> {
  if (!params.transactionDate) return [];

  const center = new Date(`${params.transactionDate}T00:00:00Z`);
  const minDate = new Date(center);
  minDate.setUTCDate(center.getUTCDate() - DUPLICATE_DATE_WINDOW_DAYS);
  const maxDate = new Date(center);
  maxDate.setUTCDate(center.getUTCDate() + DUPLICATE_DATE_WINDOW_DAYS);
  const toIsoDate = (d: Date) => d.toISOString().slice(0, 10);

  const { data: candidates } = await supabase
    .from("transactions")
    .select("id, transaction_date, total, description, document_number")
    .eq("organization_id", params.organizationId)
    .eq("supplier_id", params.supplierId)
    .eq("type", "expense")
    .gte("transaction_date", toIsoDate(minDate))
    .lte("transaction_date", toIsoDate(maxDate))
    .gte("total", params.total - DUPLICATE_AMOUNT_TOLERANCE)
    .lte("total", params.total + DUPLICATE_AMOUNT_TOLERANCE);

  if (!candidates || candidates.length === 0) return [];

  const { data: linkedDocs } = await supabase
    .from("documents")
    .select("linked_entity_id")
    .eq("organization_id", params.organizationId)
    .eq("linked_entity_type", "transaction")
    .in(
      "linked_entity_id",
      candidates.map((c) => c.id)
    );

  const linkedIds = new Set((linkedDocs ?? []).map((d) => d.linked_entity_id));
  return candidates.filter((c) => !linkedIds.has(c.id));
}

// create_transaction calcula el total sumando quantity*unit_price de
// cada línea — no usa documents.total para nada. Si las líneas del
// OCR no suman exactamente el total del documento (impuestos,
// descuentos, líneas mal leídas) la transacción quedaría con un total
// distinto al de la factura real, lo cual además rompe la propia
// deduplicación futura (el mismo documento ya no calzaría por monto
// contra su propio registro). Por eso: si la suma no calza (o no hay
// items, ej. un recibo simple), cae a un solo ítem genérico con el
// total exacto del documento.
export function buildTransactionItemsFromDocument(doc: {
  extracted_data: ExtractedDocumentData | null;
  total: number;
  provider: string | null;
  document_number: string | null;
}): Array<{ product_id: null; description: string; quantity: number; unit_price: number }> {
  const items = doc.extracted_data?.items;

  if (items && items.length > 0) {
    const sum = items.reduce(
      (acc, it) => acc + (it.quantity ?? 1) * (it.unit_price ?? 0),
      0
    );
    if (Math.abs(sum - doc.total) < DUPLICATE_AMOUNT_TOLERANCE) {
      return items.map((it) => ({
        product_id: null,
        description: it.description,
        quantity: it.quantity ?? 1,
        unit_price: it.unit_price ?? 0,
      }));
    }
  }

  const label = doc.document_number
    ? `Factura ${doc.document_number} — ${doc.provider ?? "proveedor"}`
    : `Compra — ${doc.provider ?? "proveedor"}`;

  return [{ product_id: null, description: label, quantity: 1, unit_price: doc.total }];
}

// Crea la transacción de gasto (RPC atómica ya existente, Paso 8) a
// partir de un documento ya confirmado, y vincula el documento a ella
// — el "registro" del pipeline Archivo → OCR → extracción →
// validación → deduplicación → registro. Se usa tanto para el
// auto-registro (sin duplicados detectados) como para el botón
// "Crear nuevo movimiento" (con duplicados, el usuario decidió
// ignorarlos).
export async function registerTransactionFromDocument(
  supabase: SupabaseClient,
  orgId: string,
  documentId: string,
  doc: {
    provider: string;
    document_number: string | null;
    issue_date: string | null;
    total: number;
    extracted_data: ExtractedDocumentData | null;
  },
  supplierId: string
): Promise<{ transactionId: string } | { error: string }> {
  const items = buildTransactionItemsFromDocument(doc);
  const transactionDate = doc.issue_date ?? new Date().toISOString().slice(0, 10);
  const description = doc.document_number
    ? `Factura ${doc.document_number} — ${doc.provider}`
    : `Compra — ${doc.provider}`;

  const { data: txId, error } = await supabase.rpc("create_transaction", {
    org_id: orgId,
    p_type: "expense",
    p_customer_id: null,
    p_supplier_id: supplierId,
    p_transaction_date: transactionDate,
    p_description: description,
    p_items: items,
  });

  if (error || !txId) {
    return { error: error?.message ?? "No se pudo crear la transacción" };
  }

  await supabase
    .from("transactions")
    .update({ document_number: doc.document_number })
    .eq("id", txId);

  await supabase
    .from("documents")
    .update({ linked_entity_type: "transaction", linked_entity_id: txId })
    .eq("id", documentId);

  return { transactionId: txId };
}
