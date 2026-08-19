"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Volvió a signUp() plano con el cliente normal (sin service role).
// Antes usaba generateLink() + Resend para evitar el mailer de
// Supabase del todo — se descartó porque el sandbox gratuito de
// Resend solo entrega al propio dueño de la cuenta hasta verificar un
// dominio pago. La plantilla DEFAULT de confirmación de Supabase (sin
// exigir plan Pro) alcanza: redirige con la sesión en el fragmento de
// la URL, que app/auth/confirm/page.tsx (cliente) ya sabe leer — ver
// el comentario en app/admin/users/actions.ts (inviteUser) para el
// detalle completo.
export async function signup(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const supabase = await createClient();

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm`,
    },
  });

  if (error) {
    redirect("/auth/error?error=" + encodeURIComponent(error.message));
  }

  redirect("/auth/sign-up-success");
}
