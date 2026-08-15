// Paso 16 (Búsqueda semántica, sección 16 de la especificación).
// Capa de composición de texto + generación/guardado de embeddings —
// separado de providers.ts (que solo sabe "llamar al modelo"), mismo
// criterio de capas que vision.ts respecto de providers.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { callGeminiEmbed } from "./providers";
import type { ExtractedDocumentData } from "./vision";

// Convierte number[] al literal que pgvector espera vía PostgREST
// ('[0.1,0.2,...]') — más seguro que mandar el array JS crudo como
// parámetro del RPC, que no está garantizado que se serialice bien a
// `vector` según la versión de PostgREST/pgvector.
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

// Arma un texto natural en español desde los campos ya confirmados de
// un documento (no OCR crudo, no IDs ni paths — solo contenido con
// significado real, para que la similitud semántica compare
// significado y no ruido técnico).
export function composeDocumentText(doc: {
  document_type: string | null;
  provider: string | null;
  document_number: string | null;
  total: number | null;
  currency: string | null;
  issue_date: string | null;
  notes: string | null;
  extracted_data: ExtractedDocumentData | null;
}): string {
  const parts: string[] = [];
  const tipo =
    doc.document_type === "invoice"
      ? "Factura"
      : doc.document_type === "receipt"
      ? "Boleta/recibo"
      : doc.document_type === "contract"
      ? "Contrato"
      : "Documento";
  parts.push(tipo);
  if (doc.document_number) parts.push(`N° ${doc.document_number}`);
  if (doc.provider) parts.push(`de ${doc.provider}`);
  if (doc.total != null) parts.push(`por ${doc.currency ?? ""} ${doc.total}`.trim());
  if (doc.issue_date) parts.push(`fecha ${doc.issue_date}`);
  const items = doc.extracted_data?.items;
  if (items && items.length > 0) {
    parts.push("Ítems: " + items.map((it) => it.description).filter(Boolean).join(", "));
  }
  if (doc.notes) parts.push(`Notas: ${doc.notes}`);
  return parts.join(". ");
}

export function composePhotoText(photo: {
  description: string | null;
}): string {
  return photo.description?.trim() || "Foto sin descripción";
}

// Genera y guarda (upsert) el embedding de un documento ya confirmado.
// Best-effort: nunca lanza — devuelve {success:false, error} y el
// caller decide loguear y seguir sin bloquear el flujo principal
// (mismo criterio que extractDocumentData en vision.ts).
export async function generateDocumentEmbedding(
  supabase: SupabaseClient,
  organizationId: string,
  documentId: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const { data: doc, error: fetchError } = await supabase
      .from("documents")
      .select("document_type, provider, document_number, total, currency, issue_date, notes, extracted_data")
      .eq("id", documentId)
      .single();

    if (fetchError || !doc) {
      return { success: false, error: fetchError?.message ?? "Documento no encontrado" };
    }

    const content = composeDocumentText(doc as Parameters<typeof composeDocumentText>[0]);
    const [vector] = await callGeminiEmbed([content]);

    const { error: upsertError } = await supabase.from("document_embeddings").upsert({
      document_id: documentId,
      organization_id: organizationId,
      content,
      embedding: toVectorLiteral(vector),
    });

    if (upsertError) {
      return { success: false, error: upsertError.message };
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function generatePhotoEmbedding(
  supabase: SupabaseClient,
  organizationId: string,
  photoId: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const { data: photo, error: fetchError } = await supabase
      .from("photos")
      .select("description")
      .eq("id", photoId)
      .single();

    if (fetchError || !photo) {
      return { success: false, error: fetchError?.message ?? "Foto no encontrada" };
    }

    const content = composePhotoText(photo);
    const [vector] = await callGeminiEmbed([content]);

    const { error: upsertError } = await supabase.from("photo_embeddings").upsert({
      photo_id: photoId,
      organization_id: organizationId,
      content,
      embedding: toVectorLiteral(vector),
    });

    if (upsertError) {
      return { success: false, error: upsertError.message };
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

// Para la query de búsqueda (chat tool y /documents). Devuelve el
// vector crudo — el caller decide si lo pasa por toVectorLiteral para
// mandarlo a un RPC.
export async function embedQuery(text: string): Promise<number[]> {
  const [vector] = await callGeminiEmbed([text]);
  return vector;
}
