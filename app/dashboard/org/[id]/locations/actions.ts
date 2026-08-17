"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyDeleteError } from "@/lib/supabase/errors";

export async function createLocation(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const name = formData.get("name") as string;

  // Mismo chequeo que ya usa lib/ai/tools/locations.ts para el agente.
  const { data: existing } = await supabase
    .from("locations")
    .select("id, name")
    .eq("organization_id", orgId)
    .ilike("name", name)
    .limit(1);

  if (existing && existing.length > 0) {
    redirect(
      `/dashboard/org/${orgId}/locations?error=` +
        encodeURIComponent(`Ya existe una sede llamada "${existing[0].name}".`)
    );
  }

  const { error } = await supabase.from("locations").insert({
    organization_id: orgId,
    name,
    address: (formData.get("address") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/locations?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/locations`);
  revalidatePath(`/dashboard/org/${orgId}/inventory`);
  revalidatePath(`/dashboard/org/${orgId}/transactions`);
}

export async function deleteLocation(orgId: string, id: string) {
  const supabase = await createClient();

  const { error } = await supabase.from("locations").delete().eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/locations?error=` +
        encodeURIComponent(friendlyDeleteError(error, "tiene inventario o transacciones asociadas"))
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/locations`);
}
