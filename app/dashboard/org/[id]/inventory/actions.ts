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
    // Paso 27: solo llega si la organización tiene sedes cargadas (el
    // campo no existe en el formulario si no hay ninguna) — queda
    // null para el resto de las organizaciones, igual que siempre.
    location_id: (formData.get("location_id") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/inventory?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/inventory`);
}
