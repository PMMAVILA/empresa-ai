"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { generatePhotoEmbedding } from "@/lib/ai/embeddings";
import { checkUsageLimit, incrementUsage } from "@/lib/freemium/check";

export async function uploadPhoto(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const file = formData.get("file") as File;
  if (!file || file.size === 0) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent("Elegí un archivo")
    );
  }

  // Paso 23 (Freemium): chequeo ANTES de subir el archivo.
  const storageCheck = await checkUsageLimit(supabase, orgId, "storage", file.size);
  if (!storageCheck.allowed) {
    redirect(`/dashboard/org/${orgId}/photos?error=` + encodeURIComponent(storageCheck.reason!));
  }

  const path = `${orgId}/${crypto.randomUUID()}-${file.name}`;

  const upload = await supabase.storage.from("photos").upload(path, file);
  if (upload.error) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent(upload.error.message)
    );
  }

  const { data: inserted, error } = await supabase
    .from("photos")
    .insert({
      organization_id: orgId,
      file_path: path,
      file_size: file.size,
      description: (formData.get("description") as string) || null,
    })
    .select("id")
    .single();

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent(error.message)
    );
  }

  await incrementUsage(supabase, orgId, "storage", file.size);

  // Paso 16 (búsqueda semántica): best-effort, nunca bloquea la subida.
  if (inserted) {
    const embedResult = await generatePhotoEmbedding(supabase, orgId, inserted.id);
    if (!embedResult.success) {
      console.error("[embeddings] no se pudo generar el embedding de la foto:", embedResult.error);
    }
  }

  revalidatePath(`/dashboard/org/${orgId}/photos`);
}

export async function updatePhoto(orgId: string, id: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("photos")
    .update({ description: (formData.get("description") as string) || null })
    .eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent(error.message)
    );
  }

  // Paso 16 (búsqueda semántica): la descripción cambió, hay que
  // regenerar el embedding — best-effort, nunca bloquea el guardado.
  const embedResult = await generatePhotoEmbedding(supabase, orgId, id);
  if (!embedResult.success) {
    console.error("[embeddings] no se pudo regenerar el embedding de la foto:", embedResult.error);
  }

  revalidatePath(`/dashboard/org/${orgId}/photos`);
}

export async function deletePhoto(orgId: string, id: string) {
  const supabase = await createClient();

  const { data: photo } = await supabase
    .from("photos")
    .select("file_path, file_size")
    .eq("id", id)
    .single();

  if (photo) {
    await supabase.storage.from("photos").remove([photo.file_path]);
  }

  const { error } = await supabase.from("photos").delete().eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent(error.message)
    );
  }

  // Paso 23 (Freemium): libera el cupo de almacenamiento — best-effort.
  if (photo?.file_size) {
    await incrementUsage(supabase, orgId, "storage", -photo.file_size);
  }

  revalidatePath(`/dashboard/org/${orgId}/photos`);
}
