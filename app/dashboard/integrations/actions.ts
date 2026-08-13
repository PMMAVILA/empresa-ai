"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function disconnectGoogle() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  await supabase
    .from("user_integrations")
    .delete()
    .eq("user_id", userId)
    .eq("provider", "google");

  revalidatePath("/dashboard/integrations");
}
