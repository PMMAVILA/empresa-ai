"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
