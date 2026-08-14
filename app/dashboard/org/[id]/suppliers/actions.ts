"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyDeleteError } from "@/lib/supabase/errors";

export async function createSupplier(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.from("suppliers").insert({
    organization_id: orgId,
    name: formData.get("name") as string,
    email: (formData.get("email") as string) || null,
    phone: (formData.get("phone") as string) || null,
    tax_id: (formData.get("tax_id") as string) || null,
    address: (formData.get("address") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/suppliers?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
}

export async function updateSupplier(orgId: string, id: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("suppliers")
    .update({
      name: formData.get("name") as string,
      email: (formData.get("email") as string) || null,
      phone: (formData.get("phone") as string) || null,
      tax_id: (formData.get("tax_id") as string) || null,
      address: (formData.get("address") as string) || null,
    })
    .eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/suppliers/${id}?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
  redirect(`/dashboard/org/${orgId}/suppliers`);
}

export async function deleteSupplier(orgId: string, id: string) {
  const supabase = await createClient();

  const { error } = await supabase.from("suppliers").delete().eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/suppliers?error=` +
        encodeURIComponent(friendlyDeleteError(error, "tiene transacciones asociadas"))
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/suppliers`);
}
