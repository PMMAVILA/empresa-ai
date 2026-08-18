"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth/login");
}

// Control maestro — Parte B: el alta manual pasa por el mismo gate
// que el onboarding con IA — request_new_organization en vez de
// create_organization, queda pendiente de aprobación del control
// maestro (nunca se activa sola). /dashboard ya muestra el estado
// "esperando aprobación" apenas se revalida.
export async function createOrganization(formData: FormData) {
  const supabase = await createClient();
  const orgName = formData.get("name") as string;

  const { error } = await supabase.rpc("request_new_organization", {
    org_name: orgName,
  });

  if (error) {
    redirect("/auth/error?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/dashboard");
}
