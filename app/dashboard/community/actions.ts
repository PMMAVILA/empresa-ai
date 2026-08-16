"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createPost(formData: FormData) {
  const supabase = await createClient();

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
