"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { friendlyDeleteError } from "@/lib/supabase/errors";

export async function createProduct(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const price = formData.get("price") as string;
  const cost = formData.get("cost") as string;

  const { error } = await supabase.from("products").insert({
    organization_id: orgId,
    name: formData.get("name") as string,
    sku: (formData.get("sku") as string) || null,
    price: price ? Number(price) : null,
    cost: cost ? Number(cost) : null,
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

  const { error } = await supabase
    .from("products")
    .update({
      name: formData.get("name") as string,
      sku: (formData.get("sku") as string) || null,
      price: price ? Number(price) : null,
      cost: cost ? Number(cost) : null,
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
