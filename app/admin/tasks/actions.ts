"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";

export async function approveRequest(requestId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("approve_owner_request", { request_id: requestId });

  if (error) {
    redirect("/admin/tasks?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin/tasks");
}

export async function rejectRequest(requestId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("reject_owner_request", { request_id: requestId });

  if (error) {
    redirect("/admin/tasks?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin/tasks");
}
