"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export async function login(formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  });

  if (error) {
    redirect("/auth/error?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/", "layout");
  redirect(await destinoDeEntrada(supabase));
}

/**
 * A dónde cae alguien que acaba de entrar.
 *
 * /dashboard es una lista de negocios: para quien tiene uno solo —la
 * enorme mayoría— es un peaje de un ítem en cada sesión. Se prefiere,
 * en orden: el último negocio visitado en este dispositivo (cookie que
 * pone el middleware), el único que tenga, o la lista si hay varios y
 * todavía no visitó ninguno.
 */
async function destinoDeEntrada(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<string> {
  const { data: sesion } = await supabase.auth.getClaims();
  const userId = sesion?.claims?.sub as string | undefined;
  if (!userId) return "/dashboard";

  // El `.eq("user_id")` no es opcional acá, y su ausencia no se veía:
  // la policy de lectura deja ver a todos los miembros de las
  // organizaciones propias, así que sin filtrar volvía una fila por
  // cada compañero de trabajo. Como abajo se decide por `ids.length
  // === 1`, alguien con un solo negocio pero con un empleado cargado
  // caía igual en la lista — que es exactamente el peaje que esta
  // función existe para evitar.
  const { data: membresias } = await supabase
    .from("organization_members")
    .select("organizations(id)")
    .eq("user_id", userId);

  const ids = [
    ...new Set(
      (membresias ?? []).map((m: any) => m.organizations?.id).filter(Boolean) as string[]
    ),
  ];

  if (ids.length === 0) return "/dashboard";

  const ultima = (await cookies()).get("ultima_org")?.value;
  if (ultima && ids.includes(ultima)) return `/dashboard/org/${ultima}`;

  return ids.length === 1 ? `/dashboard/org/${ids[0]}` : "/dashboard";
}
