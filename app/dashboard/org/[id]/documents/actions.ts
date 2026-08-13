"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
