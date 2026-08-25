"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rucValido } from "@/lib/facturacion/documento";

const volver = (orgId: string, msg?: string, ok = false) =>
  `/dashboard/org/${orgId}/settings/facturacion${
    msg ? `?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}` : ""
  }`;

export async function guardarDatosFiscales(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const ruc = ((formData.get("ruc") as string) || "").trim();
  if (ruc && !rucValido(ruc)) {
    redirect(volver(orgId, `El RUC ${ruc} no es válido — revisá el número.`));
  }

  const { error } = await supabase.rpc("update_organization_fiscal", {
    org_id: orgId,
    p_ruc: ruc || null,
    p_razon_social: ((formData.get("razon_social") as string) || "").trim() || null,
    p_nombre_comercial: ((formData.get("nombre_comercial") as string) || "").trim() || null,
    p_domicilio_fiscal: ((formData.get("domicilio_fiscal") as string) || "").trim() || null,
  });

  if (error) {
    redirect(
      volver(
        orgId,
        error.code === "23505"
          ? `Ya hay otra organización registrada con el RUC ${ruc}.`
          : error.message
      )
    );
  }

  revalidatePath(volver(orgId));
  redirect(volver(orgId, "Datos fiscales guardados.", true));
}

/**
 * Guarda la credencial del emisor electrónico.
 *
 * El token entra por acá y no vuelve a salir nunca: la tabla no tiene
 * policy de SELECT, así que la pantalla sólo puede saber si está
 * configurado, no cuál es. Dejar el campo vacío conserva el que ya
 * estaba (ver la función en la migración 0053) — así se puede corregir
 * la URL sin tener que volver a pegar el token.
 */
export async function guardarCredencialesEmisor(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const apiUrl = ((formData.get("api_url") as string) || "").trim();

  // Sólo HTTPS: el token viaja en el header de esa petición.
  if (apiUrl && !apiUrl.startsWith("https://")) {
    redirect(volver(orgId, "La URL del emisor tiene que empezar con https://"));
  }

  const { error } = await supabase.rpc("guardar_credenciales_emisor", {
    org_id: orgId,
    p_api_url: apiUrl,
    p_api_token: ((formData.get("api_token") as string) || "").trim(),
    p_es_prueba: formData.get("es_prueba") === "1",
  });

  if (error) redirect(volver(orgId, error.message));

  revalidatePath(volver(orgId));
  redirect(volver(orgId, "Emisor electrónico configurado.", true));
}
