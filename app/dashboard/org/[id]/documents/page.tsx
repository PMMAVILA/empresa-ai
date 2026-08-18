import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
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
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "documents");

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
    <OrgShell orgId={params.id} orgName={org.name} section="documents" email={user.email} deniedViews={deniedViews}>
      <PageHead title="DOCUMENTOS" description="Facturas, boletas y contratos — con OCR y búsqueda por significado." />
      <ErrorBanner message={searchParams.error} />

      <form method="GET" className="relative z-10 mb-4 flex gap-2">
        <input
          name="q"
          defaultValue={searchParams.q ?? ""}
          placeholder="Buscar por significado (ej. insumos agrícolas)..."
          className="min-h-[44px] flex-1 text-sm"
        />
        <button type="submit" className="btn-hud">
          Buscar
        </button>
      </form>

      {searchError && (
        <p className="relative z-10 mb-4 text-xs" style={{ color: "var(--ink-3)" }}>
          {searchError}
        </p>
      )}
      {searchParams.q && (!searchedDocs || searchedDocs.length === 0) && !searchError && (
        <p className="relative z-10 mb-4 text-xs" style={{ color: "var(--ink-3)" }}>
          Sin resultados para tu búsqueda — mostrando todos los documentos.
        </p>
      )}

      {searchedDocs && searchedDocs.length > 0 && (
        <Panel title="Resultados de tu búsqueda" icon="file" className="mb-4">
          <div className="rows">
            {searchedDocs.map((d) => (
              <div key={d.id} className="row">
                <div className="row-main">
                  <div className="row-t">{d.document_type || "Documento"}</div>
                  <div className="row-s">
                    {d.provider && <>{d.provider} · </>}
                    {d.document_number && <>N° {d.document_number} · </>}
                    {d.total != null && (
                      <>
                        {d.currency ?? ""} {d.total}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {dupDoc && dupCandidates.length > 0 && (
        <Panel title="Posible duplicado encontrado" icon="alert" className="mb-4">
          <div className="relative z-10 flex flex-col gap-2 text-sm">
            <p className="row-s">
              {dupDoc.document_number && (
                <>
                  Factura: {dupDoc.document_number}
                  <br />
                </>
              )}
              Proveedor: {dupDoc.provider}
              <br />
              Monto: {dupDoc.currency ?? ""} {dupDoc.total}
            </p>
            {dupCandidates.map((c) => (
              <div key={c.id} className="row flex-col items-stretch !gap-2">
                <p className="row-s">
                  Ya existe un movimiento similar: {c.transaction_date} · {c.total}
                  {c.description && ` · ${c.description}`}
                </p>
                <form action={associateDocumentWithTransaction.bind(null, params.id, dupDoc.id, c.id)}>
                  <button type="submit" className="btn-hud btn-hud-primary">
                    Asociar documento
                  </button>
                </form>
              </div>
            ))}
            <div className="flex gap-2 border-t pt-2">
              <form action={createTransactionFromDocument.bind(null, params.id, dupDoc.id)}>
                <button type="submit" className="btn-hud">
                  Crear nuevo movimiento
                </button>
              </form>
              <form action={dismissPossibleDuplicate.bind(null, params.id)}>
                <button type="submit" className="btn-hud">
                  Revisar
                </button>
              </form>
            </div>
          </div>
        </Panel>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${documentsWithUrls.length} documentos`} icon="file">
          {documentsWithUrls.length > 0 ? (
            <div className="flex flex-col gap-3">
              {documentsWithUrls.map((d) => (
                <div key={d.id} className="row flex-col items-stretch !gap-2">
                  <div>
                    {d.signedUrl ? (
                      <a href={d.signedUrl} target="_blank" className="row-t underline">
                        {d.document_type || "Documento"}
                      </a>
                    ) : (
                      <span className="row-t">{d.document_type || "Documento"}</span>
                    )}
                    {d.linked_entity_id && (
                      <p className="row-s">
                        Vinculado a{" "}
                        <Link
                          href={`/dashboard/org/${params.id}/transactions/${d.linked_entity_id}`}
                          className="underline"
                        >
                          una transacción
                        </Link>
                      </p>
                    )}
                    {d.notes && <p className="row-s">{d.notes}</p>}

                    {d.document_number || d.total ? (
                      <p className="row-s mt-1">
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
                  </div>

                  {d.provider && !d.pending && (
                    <form action={createSupplierFromDocument.bind(null, params.id, d.id)}>
                      <button type="submit" className="row-v cool">
                        Registrar "{d.provider}" como proveedor
                      </button>
                    </form>
                  )}

                  {d.pending ? (
                    <form
                      action={confirmDocumentExtraction.bind(null, params.id, d.id)}
                      className="flex flex-col gap-1 rounded-lg border p-2"
                      style={{ borderColor: "rgba(255,176,32,.25)", background: "rgba(255,176,32,.06)" }}
                    >
                      <p className="row-s">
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
                        className="text-xs"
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
                          className="flex-1 text-xs"
                        />
                        <input
                          name="provider_tax_id"
                          placeholder="RUC/DNI proveedor"
                          defaultValue={d.pending.extracted.provider_tax_id ?? ""}
                          className="w-28 text-xs"
                        />
                      </div>
                      {(d.pending.extracted.provider_phone ||
                        d.pending.extracted.provider_email ||
                        d.pending.extracted.provider_address) && (
                        <p className="row-s">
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
                        className="text-xs"
                      />
                      <div className="flex gap-1">
                        <input
                          name="issue_date"
                          type="date"
                          defaultValue={d.pending.extracted.issue_date ?? ""}
                          className="flex-1 text-xs"
                        />
                        <input
                          name="issue_time"
                          type="time"
                          defaultValue={d.pending.extracted.issue_time ?? ""}
                          className="w-24 text-xs"
                        />
                        <input
                          name="due_date"
                          type="date"
                          defaultValue={d.pending.extracted.due_date ?? ""}
                          className="flex-1 text-xs"
                        />
                      </div>
                      <div className="flex gap-1">
                        <input
                          name="currency"
                          placeholder="Moneda"
                          defaultValue={d.pending.extracted.currency ?? ""}
                          className="w-20 text-xs"
                        />
                        <input
                          name="total"
                          type="number"
                          step="0.01"
                          placeholder="Total"
                          defaultValue={d.pending.extracted.total ?? ""}
                          className="flex-1 text-xs"
                        />
                      </div>
                      {d.pending.extracted.items?.length > 0 && (
                        <div className="border-t pt-1 text-xs">
                          <p className="row-s">Ítems leídos (revisá contra el documento):</p>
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
                      <div className="mt-1 flex gap-2">
                        <button type="submit" className="btn-hud btn-hud-primary">
                          Confirmar y guardar
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form action={requestDocumentExtraction.bind(null, params.id, d.id)}>
                      <button type="submit" className="row-v cool">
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

                  <form action={updateDocument.bind(null, params.id, d.id)} className="flex gap-1">
                    <select
                      name="document_type"
                      defaultValue={d.document_type ?? ""}
                      className="text-xs"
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
                      className="flex-1 text-xs"
                    />
                    <button type="submit" className="btn-hud">
                      Guardar
                    </button>
                  </form>
                  <DeleteButton
                    action={deleteDocument.bind(null, params.id, d.id)}
                    confirmText="¿Eliminar este documento? Se borra también el archivo. Esta acción no se puede deshacer."
                  />
                </div>
              ))}
            </div>
          ) : (
            <Empty>Todavía no hay documentos.</Empty>
          )}
        </Panel>

        <Panel title="Subir documento" icon="file">
          <form action={uploadDocument.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <input name="file" type="file" required className="text-sm" />
            <select name="document_type" className="text-sm">
              <option value="">-- tipo --</option>
              <option value="invoice">Factura</option>
              <option value="receipt">Boleta/Recibo</option>
              <option value="contract">Contrato</option>
              <option value="other">Otro</option>
            </select>
            <input name="notes" placeholder="Notas" className="text-sm" />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Subir documento
            </button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
