"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function uploadPhoto(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const file = formData.get("file") as File;
  if (!file || file.size === 0) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent("Elegí un archivo")
    );
  }

  const path = `${orgId}/${crypto.randomUUID()}-${file.name}`;

  const upload = await supabase.storage.from("photos").upload(path, file);
  if (upload.error) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent(upload.error.message)
    );
  }

  const { error } = await supabase.from("photos").insert({
    organization_id: orgId,
    file_path: path,
    description: (formData.get("description") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/photos?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/photos`);
}
