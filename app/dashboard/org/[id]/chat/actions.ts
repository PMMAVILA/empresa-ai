"use server";

import { createClient } from "@/lib/supabase/server";
import { extractDocumentData } from "@/lib/ai/vision";
import { checkUsageLimit, incrementUsage } from "@/lib/freemium/check";
import { money } from "@/lib/money";

export type ResultadoAdjunto =
  | { ok: true; mensaje: string; documentId: string }
  | { ok: false; error: string };

/**
 * Adjuntar una foto o un archivo desde la Consola.
 *
 * La tubería (subida a Storage, cupo, OCR con failover, cupo de OCR)
 * ya existía entera en documents/actions.ts, pero ahí cada paso
 * termina en `redirect()` porque está hecha para el POST de un
 * formulario: no sirve para algo que tiene que devolverle un valor al
 * chat. Esta es la hermana que devuelve en vez de redirigir.
 *
 * Lo leído NO se carga solo: se deja como un mensaje del asistente que
 * propone los datos, y la persona confirma hablando. Como ese mensaje
 * queda en `chat_messages`, la siguiente vuelta del orquestador lo ve
 * en el historial y puede llamar a create_transaction con esos
 * números — sin ninguna herramienta nueva.
 */
export async function subirYLeerAdjunto(
  orgId: string,
  formData: FormData
): Promise<ResultadoAdjunto> {
  const supabase = await createClient();

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return { ok: false, error: "Tu sesión venció. Volvé a entrar." };

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) {
    return { ok: false, error: "No llegó ningún archivo." };
  }

  // Cupo de almacenamiento antes de subir, para no gastar el upload si
  // de todos modos se va a rechazar (mismo criterio que uploadDocument).
  const cupoStorage = await checkUsageLimit(supabase, orgId, "storage", file.size);
  if (!cupoStorage.allowed) return { ok: false, error: cupoStorage.reason! };

  // Y el de OCR antes de subir también: acá la subida y la lectura son
  // un solo gesto para la persona, así que rechazar después de haber
  // guardado el archivo dejaría basura en Storage por nada.
  const cupoOcr = await checkUsageLimit(supabase, orgId, "ocr_call");
  if (!cupoOcr.allowed) return { ok: false, error: cupoOcr.reason! };

  const bytes = await file.arrayBuffer();
  const hash = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const path = `${orgId}/${crypto.randomUUID()}-${file.name}`;

  const subida = await supabase.storage.from("documents").upload(path, file);
  if (subida.error) {
    return { ok: false, error: "No se pudo guardar el archivo. Probá de nuevo." };
  }

  const { data: doc, error: errorDoc } = await supabase
    .from("documents")
    .insert({
      organization_id: orgId,
      file_path: path,
      file_hash: hash,
      file_size: file.size,
      notes: "Adjuntado desde la Consola",
    })
    .select("id")
    .single();

  if (errorDoc || !doc) {
    // RLS rechaza el insert si quien llama no es miembro: no hace falta
    // un chequeo de rol aparte, pero sí un mensaje que se entienda.
    await supabase.storage.from("documents").remove([path]);
    return { ok: false, error: "No tenés permiso para cargar archivos en este negocio." };
  }

  await incrementUsage(supabase, orgId, "storage", file.size);

  const { data: firmada } = await supabase.storage
    .from("documents")
    .createSignedUrl(path, 300);

  if (!firmada?.signedUrl) {
    return { ok: false, error: "No se pudo abrir el archivo para leerlo." };
  }

  const lectura = await extractDocumentData(firmada.signedUrl);
  if (!lectura.success) return { ok: false, error: lectura.error };

  await incrementUsage(supabase, orgId, "ocr_call");

  const d = lectura.data;
  const moneda = d.currency ?? "PEN";
  const partes: string[] = ["Leí el documento. Esto es lo que encontré:", ""];

  if (d.provider) partes.push(`· Proveedor: ${d.provider}`);
  if (d.document_number) partes.push(`· Número: ${d.document_number}`);
  if (d.issue_date) partes.push(`· Fecha: ${d.issue_date}`);
  if (d.total !== null) partes.push(`· Total: ${money(d.total, moneda)}`);
  if (d.items?.length) {
    partes.push(`· Detalle: ${d.items.length} línea${d.items.length === 1 ? "" : "s"}`);
    for (const it of d.items.slice(0, 5)) {
      const cant = it.quantity !== null ? `${it.quantity} × ` : "";
      const precio = it.unit_price !== null ? ` a ${money(it.unit_price, moneda)}` : "";
      partes.push(`    – ${cant}${it.description}${precio}`);
    }
  }

  // La confianza se dice siempre que sea baja: es la diferencia entre
  // "confirmá esto" y "revisá esto con cuidado".
  if (d.confidence_score < 0.7) {
    partes.push("", "Ojo: la foto no se leía del todo bien, revisá los números antes de confirmar.");
  }
  partes.push("", "¿Lo cargo como movimiento? Si algo está mal, decime qué corregir.");

  const mensaje = partes.join("\n");

  // Queda en el hilo para que la próxima vuelta del orquestador tenga
  // los números en el historial. Best-effort: si falla el guardado, el
  // usuario igual ve el mensaje en pantalla.
  try {
    await supabase.from("chat_messages").insert([
      {
        organization_id: orgId,
        user_id: userId,
        role: "user",
        content: `[Adjuntó un archivo: ${file.name}]`,
      },
      { organization_id: orgId, user_id: userId, role: "assistant", content: mensaje },
    ]);
  } catch (err) {
    console.error("[consola] no se pudo guardar el adjunto en el hilo:", err);
  }

  return { ok: true, mensaje, documentId: doc.id };
}
