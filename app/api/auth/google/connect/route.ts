import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthClient, GOOGLE_SCOPES } from "@/lib/google";

// El usuario visita esto con un clic desde /dashboard/integrations —
// nunca tiene que tocar nada técnico (client id, redirect uri, etc).
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const client = getAuthClient();
  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GOOGLE_SCOPES,
  });

  return Response.redirect(url);
}
