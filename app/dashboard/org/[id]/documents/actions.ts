"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { extractDocumentData, type ExtractedDocumentData } from "@/lib/ai/vision";
import { generateDocumentEmbedding } from "@/lib/ai/embeddings";
import {
  resolveOrCreateSupplierId,
  findDuplicateCandidateTransactions,
  findDuplicateCandidateBySameFile,
  mergeDuplicateCandidates,
  registerTransactionFromDocument,
} from "@/lib/documents/duplicate-matching";
import { checkUsageLimit, incrementUsage } from "@/lib/freemium/check";

export async function uploadDocument(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const file = formData.get("file") as File;
  if (!file || file.size === 0) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("Elegí un archivo")
    );
  }

  // Paso 23 (Freemium): chequeo de cupo de almacenamiento ANTES de
  // subir el archivo — evita gastar el upload si de todos modos se va
  // a rechazar.
  const storageCheck = await checkUsageLimit(supabase, orgId, "storage", file.size);
  if (!storageCheck.allowed) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` + encodeURIComponent(storageCheck.reason!)
    );
  }

  const bytes = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  const fileHash = Buffer.from(hashBuffer).toString("hex");
  const path = `${orgId}/${crypto.randomUUID()}-${file.name}`;

  // Paso 15: mismo archivo subido dos veces (contenido idéntico) —
  // no bloquea la subida (el spec pide no borrar nada silenciosamente,
  // no prohibir resubir), solo avisa.
  const { data: dupFile } = await supabase
    .from("documents")
    .select("id")
    .eq("organization_id", orgId)
    .eq("file_hash", fileHash)
    .limit(1);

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
    file_size: file.size,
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

  await incrementUsage(supabase, orgId, "storage", file.size);

  const returnTo = (formData.get("return_to") as string) || `/dashboard/org/${orgId}/documents`;
  revalidatePath(returnTo);
  if (dupFile && dupFile.length > 0) {
    redirect(
      returnTo +
        `?error=` +
        encodeURIComponent("Este archivo ya se había subido antes (mismo contenido) — se subió igual, revisá si hace falta.")
    );
  }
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
    .select("file_path, file_size")
    .eq("id", id)
    .single();

  if (doc) {
    await supabase.storage.from("documents").remove([doc.file_path]);
  }

  const { error } = await supabase.from("documents").delete().eq("id", id);

  // Paso 23 (Freemium): libera el cupo de almacenamiento que ocupaba
  // este archivo — best-effort, no bloquea el borrado si falla.
  if (!error && doc?.file_size) {
    await incrementUsage(supabase, orgId, "storage", -doc.file_size);
  }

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

  // Paso 23 (Freemium): chequeo ANTES de gastar la llamada real de OCR.
  const ocrCheck = await checkUsageLimit(supabase, orgId, "ocr_call");
  if (!ocrCheck.allowed) {
    redirect(`/dashboard/org/${orgId}/documents?error=` + encodeURIComponent(ocrCheck.reason!));
  }

  const result = await extractDocumentData(signed.signedUrl);

  if (!result.success) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` + encodeURIComponent(result.error)
    );
  }

  await incrementUsage(supabase, orgId, "ocr_call");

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

  // Paso 15 ("registro" del pipeline OCR → extracción → validación →
  // deduplicación → registro): con proveedor y total confirmados por
  // el usuario, se intenta crear el gasto automáticamente — o se
  // detecta que ya existe un movimiento parecido y se deja que el
  // usuario decida. Solo para factura/boleta (un contrato u "otro" no
  // necesariamente es una compra, el spec habla puntualmente de
  // "factura"). Sin soporte multi-moneda hoy en create_transaction
  // (transactions.currency siempre es 'PEN') — un documento en otra
  // moneda se deja sin auto-registrar, mismo resultado que "Revisar".
  const { data: savedDoc } = await supabase
    .from("documents")
    .select("provider, provider_tax_id, document_type, document_number, total, currency, issue_date, notes, extracted_data, file_hash")
    .eq("id", documentId)
    .single();

  // Paso 16 (búsqueda semántica): best-effort — nunca bloquea la
  // confirmación del documento. Corre para cualquier document_type
  // (a diferencia del auto-registro de Paso 15, que es solo para
  // compras): un contrato o "otro" también tiene que ser buscable.
  if (savedDoc) {
    const embedResult = await generateDocumentEmbedding(supabase, orgId, documentId);
    if (!embedResult.success) {
      console.error("[embeddings] no se pudo generar el embedding del documento:", embedResult.error);
    }
  }

  const isPurchaseDocument =
    savedDoc?.document_type === "invoice" || savedDoc?.document_type === "receipt";
  const isPen = !savedDoc?.currency || savedDoc.currency.toUpperCase() === "PEN";

  if (savedDoc?.provider && savedDoc.total != null && isPurchaseDocument && isPen) {
    const { id: supplierId } = await resolveOrCreateSupplierId(supabase, orgId, {
      provider: savedDoc.provider,
      provider_tax_id: savedDoc.provider_tax_id,
      extracted_data: savedDoc.extracted_data as ExtractedDocumentData | null,
    });

    const [byNameCandidates, byFileCandidates] = await Promise.all([
      findDuplicateCandidateTransactions(supabase, {
        organizationId: orgId,
        supplierId,
        total: savedDoc.total,
        transactionDate: savedDoc.issue_date,
      }),
      findDuplicateCandidateBySameFile(supabase, {
        organizationId: orgId,
        fileHash: savedDoc.file_hash,
        excludeDocumentId: documentId,
      }),
    ]);
    const candidates = mergeDuplicateCandidates(byNameCandidates, byFileCandidates);

    if (candidates.length > 0) {
      redirect(`/dashboard/org/${orgId}/documents?possible_duplicate=${documentId}`);
    }

    await registerTransactionFromDocument(
      supabase,
      orgId,
      documentId,
      {
        provider: savedDoc.provider,
        document_number: savedDoc.document_number,
        issue_date: savedDoc.issue_date,
        total: savedDoc.total,
        extracted_data: savedDoc.extracted_data as ExtractedDocumentData | null,
      },
      supplierId
    );

    revalidatePath(`/dashboard/org/${orgId}/documents`);
    revalidatePath(`/dashboard/org/${orgId}/suppliers`);
    revalidatePath(`/dashboard/org/${orgId}/transactions`);
  }
}

// Botón "Asociar documento" de la pantalla de posible duplicado — solo
// vincula el documento (ya confirmado, su metadata ya está guardada)
// a la transacción existente elegida, sin crear nada nuevo.
export async function associateDocumentWithTransaction(
  orgId: string,
  documentId: string,
  transactionId: string
) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("documents")
    .update({ linked_entity_type: "transaction", linked_entity_id: transactionId })
    .eq("id", documentId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
  revalidatePath(`/dashboard/org/${orgId}/transactions/${transactionId}`);
  redirect(`/dashboard/org/${orgId}/documents`);
}

// Botón "Crear nuevo movimiento" — el usuario revisó los candidatos y
// decidió que no son el mismo gasto, así que se crea igual.
export async function createTransactionFromDocument(orgId: string, documentId: string) {
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("provider, provider_tax_id, document_number, total, issue_date, extracted_data")
    .eq("id", documentId)
    .single();

  if (!doc?.provider) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("Este documento no tiene un proveedor confirmado todavía")
    );
  }
  if (doc.total == null) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent("Este documento no tiene un total confirmado todavía")
    );
  }

  const { id: supplierId } = await resolveOrCreateSupplierId(supabase, orgId, {
    provider: doc.provider,
    provider_tax_id: doc.provider_tax_id,
    extracted_data: doc.extracted_data as ExtractedDocumentData | null,
  });

  const result = await registerTransactionFromDocument(
    supabase,
    orgId,
    documentId,
    {
      provider: doc.provider,
      document_number: doc.document_number,
      issue_date: doc.issue_date,
      total: doc.total,
      extracted_data: doc.extracted_data as ExtractedDocumentData | null,
    },
    supplierId
  );

  if ("error" in result) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` + encodeURIComponent(result.error)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
  revalidatePath(`/dashboard/org/${orgId}/transactions`);
  redirect(`/dashboard/org/${orgId}/documents`);
}

// Botón "Revisar" — no toca nada. El documento ya quedó confirmado
// con su metadata (guardada en confirmDocumentExtraction) pero sin
// transacción; el usuario lo resuelve a mano después (por ejemplo
// subiendo el mismo documento desde la vista de una transacción
// existente, que ya funciona).
export async function dismissPossibleDuplicate(orgId: string) {
  redirect(`/dashboard/org/${orgId}/documents`);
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

  const { created } = await resolveOrCreateSupplierId(supabase, orgId, {
    provider: doc.provider,
    provider_tax_id: doc.provider_tax_id,
    extracted_data: doc.extracted_data as ExtractedDocumentData | null,
  });

  if (!created) {
    redirect(
      `/dashboard/org/${orgId}/documents?error=` +
        encodeURIComponent(`Ya existe un proveedor llamado "${doc.provider}".`)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/documents`);
  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
}
