"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";

export async function updateOrgPlanAsAdmin(orgId: string, formData: FormData) {
  const { supabase } = await requirePlatformAdmin();

  const newPlan = formData.get("plan") as string;

  const { error } = await supabase.rpc("update_organization_plan", {
    org_id: orgId,
    new_plan: newPlan,
  });

  if (error) {
    redirect(`/admin/org/${orgId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/org/${orgId}`);
}

export async function removeMemberAsAdmin(orgId: string, memberUserId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("remove_organization_member", {
    org_id: orgId,
    member_user_id: memberUserId,
  });

  if (error) {
    redirect(`/admin/org/${orgId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/org/${orgId}`);
}

export async function restoreOrgFromDetail(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("restore_organization", { org_id: orgId });

  if (error) {
    redirect(`/admin/org/${orgId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/org/${orgId}`);
}

export async function deleteOrgFromDetail(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("soft_delete_organization", { org_id: orgId });

  if (error) {
    redirect(`/admin/org/${orgId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/org/${orgId}`);
}

export async function joinOrgFromDetail(orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("admin_join_organization", { org_id: orgId });

  if (error) {
    redirect(`/admin/org/${orgId}?error=` + encodeURIComponent(error.message));
  }

  redirect(`/dashboard/org/${orgId}`);
}
