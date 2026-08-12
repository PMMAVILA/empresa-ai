"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function addMember(orgId: string, formData: FormData) {
  const supabase = await createClient();
  const email = formData.get("email") as string;
  const role = formData.get("role") as string;

  const { error } = await supabase.rpc("add_organization_member", {
    org_id: orgId,
    member_email: email,
    member_role: role,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}`);
}
