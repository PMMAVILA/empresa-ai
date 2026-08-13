"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function recordMovement(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.from("inventory_movements").insert({
    organization_id: orgId,
    product_id: formData.get("product_id") as string,
    movement_type: formData.get("movement_type") as string,
    quantity: Number(formData.get("quantity")),
    notes: (formData.get("notes") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/inventory?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/inventory`);
}
