"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rucValido } from "@/lib/facturacion/documento";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/auth/login");
}

// Control maestro — Parte B: el alta manual pasa por el mismo gate
// que el onboarding con IA — request_new_organization en vez de
// create_organization, queda pendiente de aprobación del control
// maestro (nunca se activa sola). /dashboard ya muestra el estado
// "esperando aprobación" apenas se revalida.
export async function createOrganization(formData: FormData) {
  const supabase = await createClient();

  const orgName = ((formData.get("name") as string) || "").trim();
  const ruc = ((formData.get("ruc") as string) || "").trim();
  const razonSocial = ((formData.get("razon_social") as string) || "").trim();
  const domicilio = ((formData.get("domicilio_fiscal") as string) || "").trim();

  // El RUC se valida acá y no sólo en la base: el CHECK de la
  // migración mira el formato, pero el dígito verificador es
  // aritmética y vive en lib/facturacion. Un RUC mal tipeado que entra
  // se descubre recién cuando SUNAT rechaza el primer comprobante.
  if (ruc && !rucValido(ruc)) {
    redirect(
      "/dashboard?error=" +
        encodeURIComponent(`El RUC ${ruc} no es válido — revisá el número.`)
    );
  }

  const { error } = await supabase.rpc("request_new_organization", {
    org_name: orgName,
    p_ruc: ruc || null,
    p_razon_social: razonSocial || null,
    p_domicilio_fiscal: domicilio || null,
  });

  if (error) {
    redirect(
      "/dashboard?error=" +
        encodeURIComponent(
          error.code === "23505"
            ? `Ya hay una organización registrada con el RUC ${ruc}.`
            : error.message
        )
    );
  }

  revalidatePath("/dashboard");
}
