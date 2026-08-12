"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth/login");
}

export async function createOrganization(formData: FormData) {
  const supabase = await createClient();
  const orgName = formData.get("name") as string;

  const { error } = await supabase.rpc("create_organization", {
    org_name: orgName,
  });

  if (error) {
    redirect("/auth/error?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/dashboard");
}
