import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  uploadDocument,
  updateDocument,
  deleteDocument,
  requestDocumentExtraction,
  confirmDocumentExtraction,
  discardDocumentExtraction,
  createSupplierFromDocument,
  associateDocumentWithTransaction,
  createTransactionFromDocument,
  dismissPossibleDuplicate,
} from "./actions";
import { DeleteButton } from "@/components/DeleteButton";
import {
  findSupplierId,
  findDuplicateCandidateTransactions,
  findDuplicateCandidateBySameFile,
  mergeDuplicateCandidates,
} from "@/lib/documents/duplicate-matching";
import { embedQuery, toVectorLiteral } from "@/lib/ai/embeddings";

export default async function DocumentsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string; possible_duplicate?: string; q?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: documents } = await supabase
    .from("documents")
    .select(
      "id, file_path, file_hash, document_type, notes, linked_entity_type, linked_entity_id, created_at, provider, provider_tax_id, document_number, issue_date, issue_time, due_date, currency, total, confidence_score"
    )
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  const { data: pendingExtractions } = await supabase
    .from("pending_document_extractions")
    .select("document_id, extracted, confidence_score")
    .eq("organization_id", params.id);

  const pendingByDocument = new Map(
    (pendingExtractions ?? []).map((p) => [p.document_id, p])
  );

  const documentsWithUrls = await Promise.all(
    (documents ?? []).map(async (d) => {
      const { data: signed } = await supabase.storage
        .from("documents")
        .createSignedUrl(d.file_path, 300);
      return { ...d, signedUrl: signed?.signedUrl ?? null, pending: pendingByDocument.get(d.id) };
    })
  );

  // Paso 15: al volver del redirect de confirmDocumentExtraction con
  // ?possible_duplicate=, se recalculan los candidatos acá (solo
  // lectura — el Server Component nunca escribe) para mostrar la
  // tarjeta "Posible duplicado encontrado".
  const dupDoc = searchParams.possible_duplicate
    ? documentsWithUrls.find((d) => d.id === searchParams.possible_duplicate)
    : undefined;
  let dupCandidates: Awaited<ReturnType<typeof findDuplicateCandidateTransactions>> = [];
  if (dupDoc) {
    let byNameCandidates: typeof dupCandidates = [];
    if (dupDoc.provider && dupDoc.total != null) {
      const supplierId = await findSupplierId(supabase, params.id, {
        provider: dupDoc.provider,
        provider_tax_id: dupDoc.provider_tax_id,
      });
      if (supplierId) {
        byNameCandidates = await findDuplicateCandidateTransactions(supabase, {
          organizationId: params.id,
          supplierId,
          total: dupDoc.total,
          transactionDate: dupDoc.issue_date,
        });
      }
    }
    const byFileCandidates = await findDuplicateCandidateBySameFile(supabase, {
      organizationId: params.id,
      fileHash: dupDoc.file_hash,
      excludeDocumentId: dupDoc.id,
    });
    dupCandidates = mergeDuplicateCandidates(byNameCandidates, byFileCandidates);
  }

  // Paso 16 (búsqueda semántica): solo lectura, best-effort — si el
  // proveedor de embeddings falla (sin cupo, etc.) la página sigue
  // funcionando normal, solo sin resultados destacados.
  let searchResults: { id: string; similarity: number }[] | null = null;
  let searchError: string | null = null;
  if (searchParams.q) {
    try {
      const vector = await embedQuery(searchParams.q);
      const { data: matches, error } = await supabase.rpc("match_documents", {
        org_id: params.id,
        query_embedding: toVectorLiteral(vector),
        match_count: 5,
      });
      if (error) throw error;
      searchResults = (matches ?? []).map((m: { document_id: string; similarity: number }) => ({
        id: m.document_id,
        similarity: m.similarity,
      }));
    } catch {
      searchError = "Búsqueda semántica no disponible ahora — mostrando todos los documentos.";
    }
  }
  const searchedDocs = searchResults
    ?.map((r) => documentsWithUrls.find((d) => d.id === r.id))
    .filter((d): d is (typeof documentsWithUrls)[number] => !!d);

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Documentos</h1>
      </div>

      <form method="GET" className="w-full max-w-md flex gap-1">
        <input
          name="q"
          defaultValue={searchParams.q ?? ""}
          placeholder="Buscar por significado (ej. insumos agrícolas)..."
          className="border rounded px-3 py-2 text-sm flex-1"
        />
        <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
          Buscar
        </button>
      </form>

      {searchError && (
        <p className="text-xs text-gray-500 max-w-md text-center">{searchError}</p>
      )}

      {searchedDocs && searchedDocs.length > 0 && (
        <div className="w-full max-w-md flex flex-col gap-2">
          <p className="text-xs text-gray-500">Resultados de tu búsqueda:</p>
          <ul className="flex flex-col gap-2">
            {searchedDocs.map((d) => (
              <li key={d.id} className="border border-black rounded px-3 py-2 text-sm">
                <span className="font-medium">{d.document_type || "Documento"}</span>
                <p className="text-gray-500 text-xs">
                  {d.provider && <>{d.provider} · </>}
                  {d.document_number && <>N° {d.document_number} · </>}
                  {d.total != null && (
                    <>
                      {d.currency ?? ""} {d.total}
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-400 border-b pb-2">Todos los documentos:</p>
        </div>
      )}
      {searchParams.q && (!searchedDocs || searchedDocs.length === 0) && !searchError && (
        <p className="text-xs text-gray-500 max-w-md text-center">
          Sin resultados para tu búsqueda — mostrando todos los documentos.
        </p>
      )}

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      {dupDoc && dupCandidates.length > 0 && (
        <div className="w-full max-w-md border border-amber-400 bg-amber-50 rounded p-3 flex flex-col gap-2 text-sm">
          <p className="font-medium">Posible duplicado encontrado</p>
          <p className="text-gray-600">
            {dupDoc.document_number && <>Factura: {dupDoc.document_number}<br /></>}
            Proveedor: {dupDoc.provider}
            <br />
            Monto: {dupDoc.currency ?? ""} {dupDoc.total}
          </p>
          {dupCandidates.map((c) => (
            <div key={c.id} className="border-t pt-2 flex flex-col gap-1">
              <p className="text-gray-600">
                Ya existe un movimiento similar: {c.transaction_date} ·{" "}
                {c.total}
                {c.description && ` · ${c.description}`}
              </p>
              <form action={associateDocumentWithTransaction.bind(null, params.id, dupDoc.id, c.id)}>
                <button type="submit" className="bg-black text-white rounded px-2 py-1 text-xs">
                  Asociar documento
                </button>
              </form>
            </div>
          ))}
          <div className="flex gap-2 border-t pt-2">
            <form action={createTransactionFromDocument.bind(null, params.id, dupDoc.id)}>
              <button type="submit" className="border rounded px-2 py-1 text-xs">
                Crear nuevo movimiento
              </button>
            </form>
            <form action={dismissPossibleDuplicate.bind(null, params.id)}>
              <button type="submit" className="border rounded px-2 py-1 text-xs">
                Revisar
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {documentsWithUrls.map((d) => (
            <li key={d.id} className="border rounded px-3 py-2 text-sm">
              {d.signedUrl ? (
                <a href={d.signedUrl} target="_blank" className="underline font-medium">
                  {d.document_type || "Documento"}
                </a>
              ) : (
                <span className="font-medium">{d.document_type || "Documento"}</span>
              )}
              {d.linked_entity_id && (
                <p className="text-gray-500">
                  Vinculado a{" "}
                  <Link
                    href={`/dashboard/org/${params.id}/transactions/${d.linked_entity_id}`}
                    className="underline"
                  >
                    una transacción
                  </Link>
                </p>
              )}
              {d.notes && <p className="text-gray-500">{d.notes}</p>}

              {d.document_number || d.total ? (
                <p className="text-gray-500 text-xs mt-1">
                  {d.provider && <>{d.provider}{d.provider_tax_id && ` (${d.provider_tax_id})`} · </>}
                  {d.document_number && <>N° {d.document_number} · </>}
                  {d.total != null && (
                    <>
                      {d.currency ?? ""} {d.total}
                    </>
                  )}
                  {d.issue_date && (
                    <>
                      {" "}
                      · {d.issue_date}
                      {d.issue_time && ` ${d.issue_time}`}
                    </>
                  )}
                </p>
              ) : null}
              {d.provider && !d.pending && (
                <form action={createSupplierFromDocument.bind(null, params.id, d.id)}>
                  <button type="submit" className="text-xs underline text-gray-500">
                    Registrar "{d.provider}" como proveedor
                  </button>
                </form>
              )}

              {d.pending ? (
                <form
                  action={confirmDocumentExtraction.bind(null, params.id, d.id)}
                  className="flex flex-col gap-1 border rounded p-2 mt-2 bg-gray-50"
                >
                  <p className="text-xs text-gray-500">
                    Datos leídos automáticamente — revisá y confirmá antes de guardar
                    {d.pending.confidence_score != null &&
                      ` (confianza ${Math.round(d.pending.confidence_score * 100)}%)`}
                    :
                  </p>
                  <input type="hidden" name="extracted_data" value={JSON.stringify(d.pending.extracted)} />
                  <input type="hidden" name="confidence_score" value={d.pending.confidence_score ?? ""} />
                  <select
                    name="document_type"
                    defaultValue={d.pending.extracted.document_type ?? ""}
                    className="border rounded px-2 py-1 text-xs"
                  >
                    <option value="">-- tipo --</option>
                    <option value="invoice">Factura</option>
                    <option value="receipt">Boleta/Recibo</option>
                    <option value="contract">Contrato</option>
                    <option value="other">Otro</option>
                  </select>
                  <div className="flex gap-1">
                    <input
                      name="provider"
                      placeholder="Proveedor"
                      defaultValue={d.pending.extracted.provider ?? ""}
                      className="border rounded px-2 py-1 text-xs flex-1"
                    />
                    <input
                      name="provider_tax_id"
                      placeholder="RUC/DNI proveedor"
                      defaultValue={d.pending.extracted.provider_tax_id ?? ""}
                      className="border rounded px-2 py-1 text-xs w-28"
                    />
                  </div>
                  {(d.pending.extracted.provider_phone ||
                    d.pending.extracted.provider_email ||
                    d.pending.extracted.provider_address) && (
                    <p className="text-xs text-gray-500">
                      Contacto del proveedor leído: {[
                        d.pending.extracted.provider_phone,
                        d.pending.extracted.provider_email,
                        d.pending.extracted.provider_address,
                      ]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      — se usa al registrarlo como proveedor.
                    </p>
                  )}
                  <input
                    name="document_number"
                    placeholder="N° comprobante"
                    defaultValue={d.pending.extracted.document_number ?? ""}
                    className="border rounded px-2 py-1 text-xs"
                  />
                  <div className="flex gap-1">
                    <input
                      name="issue_date"
                      type="date"
                      defaultValue={d.pending.extracted.issue_date ?? ""}
                      className="border rounded px-2 py-1 text-xs flex-1"
                    />
                    <input
                      name="issue_time"
                      type="time"
                      defaultValue={d.pending.extracted.issue_time ?? ""}
                      className="border rounded px-2 py-1 text-xs w-24"
                    />
                    <input
                      name="due_date"
                      type="date"
                      defaultValue={d.pending.extracted.due_date ?? ""}
                      className="border rounded px-2 py-1 text-xs flex-1"
                    />
                  </div>
                  <div className="flex gap-1">
                    <input
                      name="currency"
                      placeholder="Moneda"
                      defaultValue={d.pending.extracted.currency ?? ""}
                      className="border rounded px-2 py-1 text-xs w-20"
                    />
                    <input
                      name="total"
                      type="number"
                      step="0.01"
                      placeholder="Total"
                      defaultValue={d.pending.extracted.total ?? ""}
                      className="border rounded px-2 py-1 text-xs flex-1"
                    />
                  </div>
                  {d.pending.extracted.items?.length > 0 && (
                    <div className="text-xs border-t pt-1 mt-1">
                      <p className="text-gray-500">Ítems leídos (revisá contra el documento):</p>
                      <ul className="flex flex-col gap-0.5">
                        {d.pending.extracted.items.map(
                          (
                            it: { description: string; quantity: number | null; unit_price: number | null; subtotal: number | null },
                            i: number
                          ) => (
                            <li key={i} className="flex justify-between gap-2">
                              <span>
                                {it.description}
                                {it.quantity != null && ` × ${it.quantity}`}
                              </span>
                              <span>{it.subtotal ?? it.unit_price ?? ""}</span>
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                  )}
                  <div className="flex gap-2 mt-1">
                    <button type="submit" className="bg-black text-white rounded px-2 py-1 text-xs">
                      Confirmar y guardar
                    </button>
                  </div>
                </form>
              ) : (
                <form action={requestDocumentExtraction.bind(null, params.id, d.id)} className="mt-2">
                  <button type="submit" className="text-xs underline text-gray-500">
                    Extraer datos con IA
                  </button>
                </form>
              )}
              {d.pending && (
                <DeleteButton
                  action={discardDocumentExtraction.bind(null, params.id, d.id)}
                  confirmText="¿Descartar esta extracción?"
                  label="Descartar extracción"
                />
              )}

              <form
                action={updateDocument.bind(null, params.id, d.id)}
                className="flex gap-1 mt-2"
              >
                <select
                  name="document_type"
                  defaultValue={d.document_type ?? ""}
                  className="border rounded px-2 py-1 text-xs"
                >
                  <option value="">-- tipo --</option>
                  <option value="invoice">Factura</option>
                  <option value="receipt">Boleta/Recibo</option>
                  <option value="contract">Contrato</option>
                  <option value="other">Otro</option>
                </select>
                <input
                  name="notes"
                  placeholder="Notas"
                  defaultValue={d.notes ?? ""}
                  className="border rounded px-2 py-1 text-xs flex-1"
                />
                <button type="submit" className="border rounded px-2 py-1 text-xs">
                  Guardar
                </button>
              </form>
              <DeleteButton
                action={deleteDocument.bind(null, params.id, d.id)}
                confirmText="¿Eliminar este documento? Se borra también el archivo. Esta acción no se puede deshacer."
              />
            </li>
          ))}
          {documentsWithUrls.length === 0 && (
            <p className="text-sm text-gray-500">Todavía no hay documentos.</p>
          )}
        </ul>

        <form
          action={uploadDocument.bind(null, params.id)}
          className="flex flex-col gap-2 border-t pt-3 mt-2"
        >
          <input name="file" type="file" required className="text-sm" />
          <select name="document_type" className="border rounded px-3 py-2 text-sm">
            <option value="">-- tipo --</option>
            <option value="invoice">Factura</option>
            <option value="receipt">Boleta/Recibo</option>
            <option value="contract">Contrato</option>
            <option value="other">Otro</option>
          </select>
          <input name="notes" placeholder="Notas" className="border rounded px-3 py-2 text-sm" />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Subir documento
          </button>
        </form>
      </div>
    </main>
  );
}
