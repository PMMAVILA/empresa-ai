"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { cifrar, bufferAHexBytea } from "@/lib/sunat/crypto";

// Datos fiscales (RUC, dirección, ubigeo) — necesarios para emitir
// (lib/sunat/directo.ts los exige), sin UI hasta ahora aunque la
// columna y la RPC ya existían desde el Día 3/0053. Ver
// docs/plan-facturacion-sunat.md, Día 6.
export async function updateFiscalData(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.rpc("update_organization_fiscal", {
    org_id: orgId,
    p_ruc: (formData.get("ruc") as string) || null,
    p_razon_social: (formData.get("razon_social") as string) || null,
    p_nombre_comercial: (formData.get("nombre_comercial") as string) || null,
    p_domicilio_fiscal: (formData.get("domicilio_fiscal") as string) || null,
    p_ubigueo: (formData.get("ubigueo") as string) || null,
    p_departamento: (formData.get("departamento") as string) || null,
    p_provincia: (formData.get("provincia") as string) || null,
    p_distrito: (formData.get("distrito") as string) || null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings/facturacion?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings/facturacion`);
}

// Credenciales SUNAT — usuario/clave SOL y certificado .pfx, cifrados
// acá mismo (AES-256-GCM, lib/sunat/crypto.ts) antes de tocar la
// base. Sin RPC intermedia: 0055_sunat_directo_credenciales.sql ya
// deja las policies de la tabla restringidas a owner/admin, alcanza.
//
// El certificado es opcional en cada guardado: si no se elige un
// archivo nuevo, se omite del upsert y Postgres no lo toca (ON
// CONFLICT solo actualiza las columnas presentes en el payload) — así
// se puede cambiar el usuario SOL sin tener que resubir el .pfx.
export async function saveSunatCredentials(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const ambiente = (formData.get("ambiente") as string) || "beta";
  const solUsuario = (formData.get("sol_usuario") as string) || "";
  const solClave = (formData.get("sol_clave") as string) || "";
  const certificadoClave = (formData.get("certificado_clave") as string) || "";
  const certificado = formData.get("certificado") as File | null;

  const { data: existente } = await supabase
    .from("organization_sunat_credentials")
    .select("organization_id")
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!solUsuario || (!solClave && !existente)) {
    redirect(
      `/dashboard/org/${orgId}/settings/facturacion?error=` +
        encodeURIComponent("Usuario y clave SOL son obligatorios.")
    );
  }

  const fila: Record<string, unknown> = {
    organization_id: orgId,
    ambiente,
    sol_usuario: solUsuario,
  };

  // Clave vacía en una fila que ya existe = "no la cambies" — se
  // omite del upsert (Postgres solo toca las columnas presentes en
  // ON CONFLICT DO UPDATE), nunca se pisa con vacío.
  if (solClave) {
    const claveSol = cifrar(solClave);
    fila.sol_clave_cifrada = bufferAHexBytea(claveSol.cifrado);
    fila.sol_clave_iv = bufferAHexBytea(claveSol.iv);
    fila.sol_clave_tag = bufferAHexBytea(claveSol.tag);
  }

  if (certificado && certificado.size > 0) {
    if (!certificadoClave) {
      redirect(
        `/dashboard/org/${orgId}/settings/facturacion?error=` +
          encodeURIComponent("Falta la contraseña del certificado que estás subiendo.")
      );
    }

    const pfxBytes = Buffer.from(await certificado.arrayBuffer());
    const pfx = cifrar(pfxBytes);
    const clave = cifrar(certificadoClave);

    fila.certificado_pfx_cifrado = bufferAHexBytea(pfx.cifrado);
    fila.certificado_pfx_iv = bufferAHexBytea(pfx.iv);
    fila.certificado_pfx_tag = bufferAHexBytea(pfx.tag);
    fila.certificado_clave_cifrada = bufferAHexBytea(clave.cifrado);
    fila.certificado_clave_iv = bufferAHexBytea(clave.iv);
    fila.certificado_clave_tag = bufferAHexBytea(clave.tag);
  }

  const { error } = await supabase
    .from("organization_sunat_credentials")
    .upsert(fila, { onConflict: "organization_id" });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/settings/facturacion?error=` + encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/settings/facturacion`);
}
