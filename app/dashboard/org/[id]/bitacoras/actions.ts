"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  slugificar,
  validarCampo,
  validarRegistro,
  type Campo,
} from "@/lib/bitacoras/modelo";

const lista = (orgId: string, error?: string) =>
  `/dashboard/org/${orgId}/bitacoras${error ? `?error=${encodeURIComponent(error)}` : ""}`;

const detalle = (orgId: string, bitacoraId: string, error?: string) =>
  `/dashboard/org/${orgId}/bitacoras/${bitacoraId}${
    error ? `?error=${encodeURIComponent(error)}` : ""
  }`;

export async function createBitacora(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const name = ((formData.get("name") as string) || "").trim();
  if (!name) redirect(lista(orgId, "La bitácora necesita un nombre."));

  const usaSujetos = formData.get("usa_sujetos") === "1";

  const { data, error } = await supabase
    .from("bitacoras")
    .insert({
      organization_id: orgId,
      name,
      slug: slugificar(name),
      description: (formData.get("description") as string) || null,
      frecuencia: (formData.get("frecuencia") as string) || "diaria",
      usa_sujetos: usaSujetos,
      sujeto_label: usaSujetos
        ? ((formData.get("sujeto_label") as string) || "").trim() || "Sujeto"
        : "Sujeto",
    })
    .select("id")
    .single();

  if (error || !data) {
    redirect(
      lista(
        orgId,
        error?.code === "23505"
          ? `Ya existe una bitácora que se llama parecido a "${name}".`
          : (error?.message ?? "No se pudo crear la bitácora.")
      )
    );
  }

  redirect(detalle(orgId, data.id));
}

export async function addCampo(orgId: string, bitacoraId: string, formData: FormData) {
  const supabase = await createClient();

  const label = ((formData.get("label") as string) || "").trim();
  const tipo = (formData.get("tipo") as Campo["tipo"]) || "numero";
  const rol = (formData.get("rol") as Campo["rol"]) || "medida";

  // Las opciones se escriben separadas por coma, que es como las
  // dictaría alguien en voz alta.
  const opciones = ((formData.get("opciones") as string) || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const errores = validarCampo({ label, tipo, rol, opciones });
  if (errores.length > 0) redirect(detalle(orgId, bitacoraId, errores[0]));

  const { count } = await supabase
    .from("bitacora_campos")
    .select("id", { count: "exact", head: true })
    .eq("bitacora_id", bitacoraId);

  const { error } = await supabase.from("bitacora_campos").insert({
    bitacora_id: bitacoraId,
    clave: slugificar(label),
    label,
    tipo,
    rol,
    unidad: ((formData.get("unidad") as string) || "").trim() || null,
    requerido: formData.get("requerido") === "1",
    opciones: tipo === "opcion" ? opciones : null,
    orden: count ?? 0,
  });

  if (error) {
    redirect(
      detalle(
        orgId,
        bitacoraId,
        error.code === "23505"
          ? `Ya hay un campo que se llama parecido a "${label}".`
          : error.message
      )
    );
  }

  revalidatePath(detalle(orgId, bitacoraId));
}

/** Los campos no se borran: se desactivan. Borrarlos dejaría los
 *  registros viejos con un dato que ya nadie sabe leer. */
export async function toggleCampo(
  orgId: string,
  bitacoraId: string,
  campoId: string,
  activo: boolean
) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("bitacora_campos")
    .update({ activo: !activo })
    .eq("id", campoId)
    .eq("bitacora_id", bitacoraId);

  if (error) redirect(detalle(orgId, bitacoraId, error.message));
  revalidatePath(detalle(orgId, bitacoraId));
}

export async function addSujeto(orgId: string, bitacoraId: string, formData: FormData) {
  const supabase = await createClient();

  const nombre = ((formData.get("nombre") as string) || "").trim();
  if (!nombre) redirect(detalle(orgId, bitacoraId, "El sujeto necesita un nombre."));

  const poblacionCruda = (formData.get("poblacion_inicial") as string) || "";
  const poblacion = poblacionCruda.trim() ? Number(poblacionCruda.replace(",", ".")) : null;

  if (poblacion !== null && (!Number.isFinite(poblacion) || poblacion < 0)) {
    redirect(detalle(orgId, bitacoraId, "La población inicial tiene que ser un número positivo."));
  }

  const { error } = await supabase.from("bitacora_sujetos").insert({
    organization_id: orgId,
    bitacora_id: bitacoraId,
    nombre,
    poblacion_inicial: poblacion,
    unidad_poblacion: ((formData.get("unidad_poblacion") as string) || "").trim() || null,
    inicio: (formData.get("inicio") as string) || null,
    location_id: (formData.get("location_id") as string) || null,
  });

  if (error) redirect(detalle(orgId, bitacoraId, error.message));
  revalidatePath(detalle(orgId, bitacoraId));
}

export async function cerrarSujeto(orgId: string, bitacoraId: string, sujetoId: string) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("bitacora_sujetos")
    .update({ activo: false, fin: new Date().toISOString().slice(0, 10) })
    .eq("id", sujetoId)
    .eq("organization_id", orgId);

  if (error) redirect(detalle(orgId, bitacoraId, error.message));
  revalidatePath(detalle(orgId, bitacoraId));
}

export async function addRegistro(orgId: string, bitacoraId: string, formData: FormData) {
  const supabase = await createClient();

  const { data: campos } = await supabase
    .from("bitacora_campos")
    .select("clave, label, tipo, rol, unidad, requerido, opciones, orden, activo")
    .eq("bitacora_id", bitacoraId)
    .order("orden");

  // Lo que llega del formulario es todo texto; validarRegistro lo
  // convierte a los tipos reales y avisa qué está mal antes de
  // escribir nada.
  const entrada: Record<string, unknown> = {};
  for (const c of (campos ?? []) as Campo[]) entrada[c.clave] = formData.get(`c_${c.clave}`);

  const { datos, errores } = validarRegistro((campos ?? []) as Campo[], entrada);
  if (errores.length > 0) redirect(detalle(orgId, bitacoraId, errores.join(" ")));

  const { error } = await supabase.from("bitacora_registros").insert({
    organization_id: orgId,
    bitacora_id: bitacoraId,
    sujeto_id: (formData.get("sujeto_id") as string) || null,
    fecha: (formData.get("fecha") as string) || new Date().toISOString().slice(0, 10),
    datos,
    nota: ((formData.get("nota") as string) || "").trim() || null,
  });

  if (error) redirect(detalle(orgId, bitacoraId, error.message));
  revalidatePath(detalle(orgId, bitacoraId));
}

export async function deleteRegistro(orgId: string, bitacoraId: string, registroId: string) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("bitacora_registros")
    .delete()
    .eq("id", registroId)
    .eq("organization_id", orgId);

  if (error) redirect(detalle(orgId, bitacoraId, error.message));
  revalidatePath(detalle(orgId, bitacoraId));
}

export async function deleteBitacora(orgId: string, bitacoraId: string) {
  const supabase = await createClient();

  // Campos, sujetos y registros se van en cascada.
  const { error } = await supabase
    .from("bitacoras")
    .delete()
    .eq("id", bitacoraId)
    .eq("organization_id", orgId);

  if (error) redirect(detalle(orgId, bitacoraId, error.message));
  redirect(lista(orgId));
}
