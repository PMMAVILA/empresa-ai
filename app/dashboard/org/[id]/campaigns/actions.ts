"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const volver = (orgId: string, error?: string) =>
  `/dashboard/org/${orgId}/campaigns${error ? `?error=${encodeURIComponent(error)}` : ""}`;

export async function createCampaign(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const kind = formData.get("kind") as string;
  const valorCrudo = Number(formData.get("value") ?? 0);
  if (!Number.isFinite(valorCrudo) || valorCrudo < 0) {
    redirect(volver(orgId, "El valor tiene que ser un número positivo."));
  }

  // En la pantalla el porcentaje se escribe como 10, no como 0.10 —
  // nadie piensa en fracciones. La conversión pasa acá y no en el
  // motor, que trabaja siempre con la fracción.
  const value = kind === "percent" ? valorCrudo / 100 : valorCrudo;

  const dias = formData
    .getAll("weekdays")
    .map((d) => Number(d))
    .filter((d) => d >= 1 && d <= 7);

  const { data: campana, error } = await supabase
    .from("campaigns")
    .insert({
      organization_id: orgId,
      name: (formData.get("name") as string).trim(),
      kind,
      value,
      starts_on: (formData.get("starts_on") as string) || null,
      ends_on: (formData.get("ends_on") as string) || null,
      // Vacío = todos los días, que es lo que espera el motor.
      weekdays: dias.length > 0 ? dias : null,
      min_amount: formData.get("min_amount") ? Number(formData.get("min_amount")) : null,
    })
    .select("id")
    .single();

  if (error || !campana) {
    redirect(volver(orgId, error?.message ?? "No se pudo crear la campaña."));
  }

  // Sin filas en las tablas de unión la campaña alcanza todo: todas
  // las sedes, todo el catálogo. Es el caso más común, así que no se
  // inserta nada cuando no se marcó nada.
  const sedes = formData.getAll("location_ids") as string[];
  if (sedes.length > 0) {
    await supabase
      .from("campaign_locations")
      .insert(sedes.map((location_id) => ({ campaign_id: campana.id, location_id })));
  }

  const productos = formData.getAll("product_ids") as string[];
  if (productos.length > 0) {
    await supabase
      .from("campaign_products")
      .insert(productos.map((product_id) => ({ campaign_id: campana.id, product_id })));
  }

  const codigo = ((formData.get("code") as string) || "").trim();
  if (codigo) {
    const { error: errCodigo } = await supabase.from("campaign_codes").insert({
      organization_id: orgId,
      campaign_id: campana.id,
      code: codigo,
      kind: (formData.get("code_kind") as string) || "general",
    });
    if (errCodigo) {
      redirect(volver(orgId, `La campaña se creó, pero el código no: ${errCodigo.message}`));
    }
  }

  revalidatePath(volver(orgId));
  redirect(volver(orgId));
}

export async function toggleCampaign(orgId: string, id: string, activa: boolean) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("campaigns")
    .update({ active: !activa })
    .eq("id", id)
    .eq("organization_id", orgId);
  if (error) redirect(volver(orgId, error.message));
  revalidatePath(volver(orgId));
}

export async function addCampaignCode(orgId: string, campaignId: string, formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("campaign_codes").insert({
    organization_id: orgId,
    campaign_id: campaignId,
    code: ((formData.get("code") as string) || "").trim(),
    kind: (formData.get("code_kind") as string) || "general",
    member_user_id: (formData.get("member_user_id") as string) || null,
    max_uses: formData.get("max_uses") ? Number(formData.get("max_uses")) : null,
  });
  if (error) redirect(volver(orgId, error.message));
  revalidatePath(volver(orgId));
}
