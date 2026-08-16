"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// La comunidad es intencionalmente independiente de cualquier
// organización (ver 0022_community.sql) — no tiene sentido cargarle
// las imágenes a la cuota de Freemium de una organización puntual
// (¿cuál, si el usuario pertenece a varias?). En vez de eso, un límite
// fijo simple acá mismo, para que nadie suba contenido descontrolado.
const MAX_IMAGES_PER_POST = 4;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

async function uploadPostImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  postId: string,
  userId: string,
  files: File[]
) {
  const valid = files.filter((f) => f && f.size > 0).slice(0, MAX_IMAGES_PER_POST);

  for (let i = 0; i < valid.length; i++) {
    const file = valid[i];
    if (file.size > MAX_IMAGE_BYTES) continue; // se ignora en silencio, no rompe el resto del post

    const path = `${userId}/${crypto.randomUUID()}-${file.name}`;
    const upload = await supabase.storage.from("community-images").upload(path, file);
    if (upload.error) continue;

    await supabase.from("community_post_images").insert({
      post_id: postId,
      image_path: path,
      position: i,
    });
  }
}

export async function createPost(formData: FormData) {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getClaims();
  const userId = authData?.claims?.sub as string | undefined;

  const category = formData.get("category") as string;
  const type = formData.get("type") as string;
  const title = formData.get("title") as string;
  const body = formData.get("body") as string;

  if (!title?.trim() || !body?.trim()) {
    redirect("/dashboard/community?error=" + encodeURIComponent("Completá título y contenido"));
  }

  const { data, error } = await supabase
    .from("community_posts")
    .insert({ category, type, title, body })
    .select("id")
    .single();

  if (error) {
    redirect("/dashboard/community?error=" + encodeURIComponent(error.message));
  }

  const images = formData.getAll("images") as File[];
  if (userId && images.length > 0) {
    await uploadPostImages(supabase, data.id, userId, images);
  }

  revalidatePath("/dashboard/community");
  redirect(`/dashboard/community/${data.id}`);
}

export async function createReply(postId: string, formData: FormData) {
  const supabase = await createClient();

  const body = formData.get("body") as string;
  if (!body?.trim()) {
    redirect(`/dashboard/community/${postId}?error=` + encodeURIComponent("Escribí una respuesta"));
  }

  const { error } = await supabase.from("community_replies").insert({ post_id: postId, body });

  if (error) {
    redirect(`/dashboard/community/${postId}?error=` + encodeURIComponent(error.message));
  }

  revalidatePath(`/dashboard/community/${postId}`);
}
