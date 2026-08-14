"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { extractDocumentData } from "@/lib/ai/vision";

export async function uploadDocument(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const file = formData.get("file") as File;
  if (!file || file.size === 0) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("Elegí un archivo")
    );
  }

  const bytes = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  const fileHash = Buffer.from(hashBuffer).toString("hex");
  const path = `${orgId}/${crypto.randomUUID()}-${file.name}`;

  const upload = await supabase.storage.from("documents").upload(path, file);
  if (upload.error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(upload.error.message)
    );
  }

  const linkedEntityId = (formData.get("linked_entity_id") as string) || null;

  const { error } = await supabase.from("documents").insert({
    organization_id: orgId,
    file_path: path,
    file_hash: fileHash,
    document_type: (formData.get("document_type") as string) || null,
    notes: (formData.get("notes") as string) || null,
    linked_entity_type: linkedEntityId ? "transaction" : null,
    linked_entity_id: linkedEntityId,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(error.message)
    );
  }

  const returnTo = (formData.get("return_to") as string) || `/dashboard/org/${orgId}/documents`;
  revalidatePath(returnTo);
  redirect(returnTo);
}

export async function updateDocument(orgId: string, id: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("documents")
    .update({
      document_type: (formData.get("document_type") as string) || null,
      notes: (formData.get("notes") as string) || null,
    })
    .eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
}

export async function deleteDocument(orgId: string, id: string) {
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("file_path")
    .eq("id", id)
    .single();

  if (doc) {
    await supabase.storage.from("documents").remove([doc.file_path]);
  }

  const { error } = await supabase.from("documents").delete().eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
}

// Paso 14 (OCR/visión): dispara la extracción y la deja guardada como
// "pendiente de confirmación" — nunca escribe directo sobre
// `documents`. El usuario tiene que revisar y confirmar (o descartar)
// antes de que estos datos cuenten como reales, mismo criterio que la
// vista previa de correo (Sub-pasada 5).
export async function requestDocumentExtraction(orgId: string, documentId: string) {
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("file_path")
    .eq("id", documentId)
    .single();

  if (!doc) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("Documento no encontrado")
    );
  }

  const { data: signed } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.file_path, 300);

  if (!signed?.signedUrl) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("No se pudo generar el link temporal del archivo")
    );
  }

  const result = await extractDocumentData(signed.signedUrl);

  if (!result.success) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` + encodeURIComponent(result.error)
    );
  }

  const { error } = await supabase.from("pending_document_extractions").upsert({
    document_id: documentId,
    organization_id: orgId,
    extracted: result.data,
    ai_provider: "gemini",
    confidence_score: result.data.confidence_score,
    created_at: new Date().toISOString(),
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
}

// El usuario confirma (con eventuales correcciones a mano) los datos
// extraídos — recién acá se escriben de verdad en `documents`. La
// auditoría (Paso 9) registra este UPDATE automáticamente, sin código
// adicional.
export async function confirmDocumentExtraction(
  orgId: string,
  documentId: string,
  formData: FormData
) {
  const supabase = await createClient();

  const total = formData.get("total") as string;

  const { error } = await supabase
    .from("documents")
    .update({
      document_type: (formData.get("document_type") as string) || null,
      provider: (formData.get("provider") as string) || null,
      provider_tax_id: (formData.get("provider_tax_id") as string) || null,
      document_number: (formData.get("document_number") as string) || null,
      issue_date: (formData.get("issue_date") as string) || null,
      issue_time: (formData.get("issue_time") as string) || null,
      due_date: (formData.get("due_date") as string) || null,
      currency: (formData.get("currency") as string) || null,
      total: total ? Number(total) : null,
      confidence_score: (formData.get("confidence_score") as string) || null,
      extracted_data: JSON.parse((formData.get("extracted_data") as string) || "null"),
    })
    .eq("id", documentId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(error.message)
    );
  }

  // Uso único: como con pending_email_previews, se borra después de
  // confirmar para que no se pueda volver a "confirmar" la misma
  // extracción dos veces.
  await supabase.from("pending_document_extractions").delete().eq("document_id", documentId);

  revalidatePath(`/dashboard/org/${orgId}/documents`);
}

// Descarta la extracción propuesta sin tocar `documents` — para
// cuando la lectura salió mal (foto borrosa, documento no legible).
export async function discardDocumentExtraction(orgId: string, documentId: string) {
  const supabase = await createClient();

  await supabase.from("pending_document_extractions").delete().eq("document_id", documentId);

  revalidatePath(`/dashboard/org/${orgId}/documents`);
}

// A pedido del usuario: un documento ya confirmado con datos de
// proveedor (nombre + RUC) se puede registrar como proveedor real de
// un clic, para poder recontactarlo o agendarlo después — sin tener
// que volver a tipear el nombre a mano en /suppliers. Chequea
// duplicados por nombre antes de insertar, mismo criterio que ya usa
// el agente de IA en lib/ai/tools/suppliers.ts (acá no existía
// todavía porque este formulario es de uso humano, no del agente).
export async function createSupplierFromDocument(orgId: string, documentId: string) {
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("provider, provider_tax_id, extracted_data")
    .eq("id", documentId)
    .single();

  if (!doc?.provider) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("Este documento no tiene un proveedor confirmado todavía")
    );
  }

  const { data: existing } = await supabase
    .from("suppliers")
    .select("id")
    .eq("organization_id", orgId)
    .ilike("name", doc.provider)
    .limit(1);

  if (existing && existing.length > 0) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(`Ya existe un proveedor llamado "${doc.provider}".`)
    );
  }

  // Teléfono/email/dirección viven en extracted_data (son datos del
  // proveedor, no del documento en sí, así que no tienen columna
  // propia en `documents`) — se completan si la extracción los pudo
  // leer, quedan en null si no.
  const extracted = (doc.extracted_data as {
    provider_phone?: string | null;
    provider_email?: string | null;
    provider_address?: string | null;
  } | null) ?? {};

  const { error } = await supabase.from("suppliers").insert({
    organization_id: orgId,
    name: doc.provider,
    tax_id: doc.provider_tax_id,
    phone: extracted.provider_phone ?? null,
    email: extracted.provider_email ?? null,
    address: extracted.provider_address ?? null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
}
