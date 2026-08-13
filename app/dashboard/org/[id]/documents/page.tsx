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
} from "./actions";
import { DeleteButton } from "@/components/DeleteButton";

export default async function DocumentsPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: documents } = await supabase
    .from("documents")
    .select(
      "id, file_path, document_type, notes, linked_entity_type, linked_entity_id, created_at, provider, document_number, issue_date, due_date, currency, total, confidence_score"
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

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Documentos</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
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
                  {d.provider && <>{d.provider} · </>}
                  {d.document_number && <>N° {d.document_number} · </>}
                  {d.total != null && (
                    <>
                      {d.currency ?? ""} {d.total}
                    </>
                  )}
                  {d.issue_date && <> · {d.issue_date}</>}
                </p>
              ) : null}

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
                  <input
                    name="provider"
                    placeholder="Proveedor"
                    defaultValue={d.pending.extracted.provider ?? ""}
                    className="border rounded px-2 py-1 text-xs"
                  />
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
