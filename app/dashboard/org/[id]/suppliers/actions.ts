"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createSupplier(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.from("suppliers").insert({
    organization_id: orgId,
    name: formData.get("name") as string,
    email: (formData.get("email") as string) || null,
    phone: (formData.get("phone") as string) || null,
    tax_id: (formData.get("tax_id") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/suppliers?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
}
