"use server";

import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { sendSignupConfirmationEmail } from "@/lib/email/resend";

// Antes usaba supabase.auth.signUp() con el cliente normal — dispara
// el mailer nativo de Supabase con la plantilla "Confirm signup", que
// sin personalizar (exige plan Pro, no disponible acá) no le pasa
// token_hash/type a /auth/confirm. Pedido explícito del usuario:
// dejar de depender de Supabase para esto del todo, mismo criterio
// ya aplicado a las invitaciones (app/admin/users/actions.ts).
//
// generateLink({ type: "signup" }) crea la cuenta sin confirmar Y
// devuelve el token_hash en un solo paso (no hace falta un
// admin.createUser() aparte) — no manda ningún email por su cuenta,
// lo manda lib/email/resend.ts en su lugar.
//
// Es la única acción de este archivo que usa la service role sin
// autorizar primero con el cliente normal — no aplica acá el patrón
// de "requirePlatformAdmin() antes" de lib/supabase/service.ts: el
// alta pública es de por sí sin sesión previa, cualquiera puede
// registrarse.
export async function signup(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  let errorMessage: string | null = null;
  try {
    const service = createServiceClient();
    const { data, error } = await service.auth.admin.generateLink({
      type: "signup",
      email,
      password,
    });
    if (error) {
      errorMessage = error.message;
    } else {
      const hashedToken = data.properties?.hashed_token;
      const confirmLink = `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm?token_hash=${hashedToken}&type=signup&next=/dashboard`;
      await sendSignupConfirmationEmail(email, confirmLink);
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Error desconocido al crear la cuenta.";
  }

  if (errorMessage) {
    redirect("/auth/error?error=" + encodeURIComponent(errorMessage));
  }

  redirect("/auth/sign-up-success");
}
