"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createTask(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.from("tasks").insert({
    organization_id: orgId,
    title: formData.get("title") as string,
    description: (formData.get("description") as string) || null,
    priority: (formData.get("priority") as string) || "medium",
    due_date: (formData.get("due_date") as string) || null,
    source: "manual",
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/tasks?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/tasks`);
}

const NEXT_STATUS: Record<string, string> = {
  pending: "in_progress",
  in_progress: "done",
};

export async function advanceTaskStatus(orgId: string, taskId: string, currentStatus: string) {
  const supabase = await createClient();

  const next = NEXT_STATUS[currentStatus];
  if (!next) return;

  const { error } = await supabase.from("tasks").update({ status: next }).eq("id", taskId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/tasks?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/tasks`);
}

export async function deleteTask(orgId: string, taskId: string) {
  const supabase = await createClient();

  const { error } = await supabase.from("tasks").delete().eq("id", taskId);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/tasks?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/tasks`);
}
