"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyDeleteError } from "@/lib/supabase/errors";

export async function createProduct(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const name = formData.get("name") as string;
  const price = formData.get("price") as string;
  const cost = formData.get("cost") as string;
  const minStock = formData.get("min_stock") as string;

  // Mismo chequeo que ya usa lib/ai/tools/products.ts para el
  // agente — acá faltaba en el formulario humano.
  const { data: existing } = await supabase
    .from("products")
    .select("id, name")
    .eq("organization_id", orgId)
    .ilike("name", name)
    .limit(1);

  if (existing && existing.length > 0) {
    redirect(
      `/dashboard/org/${orgId}/products?error=` +
        encodeURIComponent(`Ya existe un producto llamado "${existing[0].name}".`)
    );
  }

  const { error } = await supabase.from("products").insert({
    organization_id: orgId,
    name,
    sku: (formData.get("sku") as string) || null,
    price: price ? Number(price) : null,
    cost: cost ? Number(cost) : null,
    // Vacío = este producto no alerta por stock (ver migración 0041a):
    // sin un número no hay forma de saber qué es "poco" para él.
    min_stock: minStock ? Number(minStock) : null,
  });

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/products?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/products`);
}

export async function updateProduct(orgId: string, id: string, formData: FormData) {
  const supabase = await createClient();

  const price = formData.get("price") as string;
  const cost = formData.get("cost") as string;
  const minStock = formData.get("min_stock") as string;

  const { error } = await supabase
    .from("products")
    .update({
      name: formData.get("name") as string,
      sku: (formData.get("sku") as string) || null,
      price: price ? Number(price) : null,
      cost: cost ? Number(cost) : null,
      min_stock: minStock ? Number(minStock) : null,
    })
    .eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/products/${id}?error=` +
        encodeURIComponent(error.message)
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/products`);
  redirect(`/dashboard/org/${orgId}/products`);
}

export async function deleteProduct(orgId: string, id: string) {
  const supabase = await createClient();

  const { error } = await supabase.from("products").delete().eq("id", id);

  if (error) {
    redirect(
      `/dashboard/org/${orgId}/products?error=` +
        encodeURIComponent(
          friendlyDeleteError(error, "está vinculado a transacciones o movimientos de inventario")
        )
    );
  }

  revalidatePath(`/dashboard/org/${orgId}/products`);
}
