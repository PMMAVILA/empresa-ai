"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";

// Gestión de usuarios (control maestro, Parte B): supabase.auth.admin.*
// exige la service role — pero la autorización sigue pasando PRIMERO
// por requirePlatformAdmin() (cliente normal, con RLS); el cliente de
// service role recién se crea después de esa validación, nunca antes,
// mismo criterio que ya usa el webhook de WhatsApp.

export async function inviteUser(formData: FormData) {
  await requirePlatformAdmin();
  const email = formData.get("email") as string;

  const service = createServiceClient();
  const { error } = await service.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm`,
  });

  if (error) {
    redirect("/admin/users?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin/users");
}

// No hay "desactivado" nativo en Supabase Auth — ban_duration es el
// equivalente estándar (no borra nada, solo bloquea el login).
export async function banUser(userId: string) {
  await requirePlatformAdmin();

  const service = createServiceClient();
  const { error } = await service.auth.admin.updateUserById(userId, {
    ban_duration: "876000h", // ~100 años
  });

  if (error) {
    redirect("/admin/users?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
}

export async function reactivateUser(userId: string) {
  await requirePlatformAdmin();

  const service = createServiceClient();
  const { error } = await service.auth.admin.updateUserById(userId, {
    ban_duration: "none",
  });

  if (error) {
    redirect("/admin/users?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
}

// full_name es un dato normal de profiles — no hace falta la service
// role para esto, el cliente normal (con RLS) alcanza.
export async function updateUserName(userId: string, formData: FormData) {
  const { supabase } = await requirePlatformAdmin();
  const fullName = (formData.get("full_name") as string) || null;

  const { error } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", userId);

  if (error) {
    redirect(`/admin/users/${userId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/users/${userId}`);
}

export async function addMemberAsAdmin(userId: string, formData: FormData) {
  const orgId = formData.get("org_id") as string;
  const role = formData.get("role") as string;
  await setMemberRoleAsAdmin(userId, orgId, role);
}

export async function setMemberRoleFromForm(userId: string, orgId: string, formData: FormData) {
  await setMemberRoleAsAdmin(userId, orgId, formData.get("role") as string);
}

export async function setMemberRoleAsAdmin(userId: string, orgId: string, newRole: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("admin_set_member_role", {
    org_id: orgId,
    member_user_id: userId,
    new_role: newRole,
  });

  if (error) {
    redirect(`/admin/users/${userId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/users/${userId}`);
}

export async function removeMemberFromOrgAsAdmin(userId: string, orgId: string) {
  const { supabase } = await requirePlatformAdmin();

  const { error } = await supabase.rpc("remove_organization_member", {
    org_id: orgId,
    member_user_id: userId,
  });

  if (error) {
    redirect(`/admin/users/${userId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/admin/users/${userId}`);
}
