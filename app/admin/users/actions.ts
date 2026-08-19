"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { sendInviteEmail } from "@/lib/email/resend";

// Gestión de usuarios (control maestro, Parte B): supabase.auth.admin.*
// exige la service role — pero la autorización sigue pasando PRIMERO
// por requirePlatformAdmin() (cliente normal, con RLS); el cliente de
// service role recién se crea después de esa validación, nunca antes,
// mismo criterio que ya usa el webhook de WhatsApp.

// Bug real reportado por el usuario: "ERROR 3485824322" — ese número
// es el "digest" que Next.js le pone a una excepción NO controlada en
// producción (tapa el mensaje real por seguridad). createServiceClient()
// tira una excepción de verdad (no un {error}) si falta la env var, y
// cualquier falla de red de la API de auth.admin.* también puede
// llegar como excepción — sin try/catch, cualquiera de las dos
// rompía la Server Action entera en vez de mostrar un error legible.
// redirect() va SIEMPRE afuera del try/catch: internamente funciona
// tirando su propia excepción especial, y atraparla acá adentro la
// rompería.
//
// Bug real reportado por el usuario: "Falta token_hash o type" al
// abrir el link de invitación. inviteUserByEmail() manda el correo
// usando la plantilla "Invite user" del Dashboard de Supabase, que
// por defecto apunta al endpoint de verificación DE SUPABASE (no a
// nuestro /auth/confirm) — para corregirlo hay que personalizar esa
// plantilla, y eso exige plan Pro. En vez de pagarlo (o de mostrar el
// link para mandarlo a mano — el usuario pidió explícitamente que
// salga por email real), se evita el mailer de Supabase del todo:
// generateLink() arma el enlace real (mismo token_hash que usaría el
// mailer nativo) sin mandar ningún correo, y lib/email/resend.ts lo
// manda por Resend en su lugar.
export async function inviteUser(formData: FormData) {
  await requirePlatformAdmin();
  const email = formData.get("email") as string;

  let errorMessage: string | null = null;
  try {
    const service = createServiceClient();
    const { data, error } = await service.auth.admin.generateLink({
      type: "invite",
      email,
    });
    if (error) {
      errorMessage = error.message;
    } else {
      const hashedToken = data.properties?.hashed_token;
      const inviteLink = `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm?token_hash=${hashedToken}&type=invite&next=/dashboard`;
      await sendInviteEmail(email, inviteLink);
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Error desconocido al invitar.";
  }

  if (errorMessage) {
    redirect("/admin/users?error=" + encodeURIComponent(errorMessage));
  }

  revalidatePath("/admin/users");
  redirect(`/admin/users?invited=${encodeURIComponent(email)}`);
}

// No hay "desactivado" nativo en Supabase Auth — ban_duration es el
// equivalente estándar (no borra nada, solo bloquea el login).
export async function banUser(userId: string) {
  await requirePlatformAdmin();

  let errorMessage: string | null = null;
  try {
    const service = createServiceClient();
    const { error } = await service.auth.admin.updateUserById(userId, {
      ban_duration: "876000h", // ~100 años
    });
    if (error) errorMessage = error.message;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Error desconocido al dar de baja.";
  }

  if (errorMessage) {
    redirect("/admin/users?error=" + encodeURIComponent(errorMessage));
  }

  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
}

export async function reactivateUser(userId: string) {
  await requirePlatformAdmin();

  let errorMessage: string | null = null;
  try {
    const service = createServiceClient();
    const { error } = await service.auth.admin.updateUserById(userId, {
      ban_duration: "none",
    });
    if (error) errorMessage = error.message;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Error desconocido al reactivar.";
  }

  if (errorMessage) {
    redirect("/admin/users?error=" + encodeURIComponent(errorMessage));
  }

  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
}

// Pedido del usuario: además de "Dar de baja" (bloquea el login,
// no borra nada), eliminar un usuario de verdad. Dos resguardos antes
// de llamar a la API:
//   1. Nunca la propia cuenta del control maestro (se dejaría afuera
//      sin querer, sin nadie más que pueda reactivarla desde acá).
//   2. Si es owner de alguna organización activa, se bloquea con el
//      detalle de cuáles — organization_members es on delete cascade,
//      así que sin este chequeo la organización quedaría sin dueño/a
//      en silencio, sin ningún error que avise.
export async function deleteUserPermanently(userId: string) {
  const { supabase, user } = await requirePlatformAdmin();

  if (userId === user.sub) {
    redirect(
      `/admin/users/${userId}?error=` +
        encodeURIComponent("No podés eliminar tu propia cuenta de control maestro.")
    );
  }

  const { data: ownedOrgs } = await supabase.rpc("admin_user_owned_active_orgs", {
    target_user_id: userId,
  });

  if (ownedOrgs && ownedOrgs.length > 0) {
    const nombres = ownedOrgs.map((o: any) => o.org_name).join(", ");
    redirect(
      `/admin/users/${userId}?error=` +
        encodeURIComponent(
          `Es dueño/a de: ${nombres}. Reasigná el rol de owner a otra persona (o archivá esas organizaciones) antes de eliminarlo permanentemente.`
        )
    );
  }

  let errorMessage: string | null = null;
  try {
    const service = createServiceClient();
    const { error } = await service.auth.admin.deleteUser(userId);
    if (error) errorMessage = error.message;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Error desconocido al eliminar.";
  }

  if (errorMessage) {
    redirect(`/admin/users/${userId}?error=` + encodeURIComponent(errorMessage));
  }

  revalidatePath("/admin/users");
  redirect("/admin/users");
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
