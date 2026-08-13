import { google } from "googleapis";
import { redirect } from "next/navigation";
import { type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthClient, GOOGLE_SCOPES } from "@/lib/google";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;

  if (!userId) {
    redirect("/auth/login");
  }

  const code = new URL(request.url).searchParams.get("code");
  if (!code) {
    redirect(
      "/dashboard/integrations?error=" + encodeURIComponent("Falta el código de Google")
    );
  }

  const client = getAuthClient();
  let refreshToken: string | null | undefined;
  let email: string | null = null;

  // OJO: redirect() de Next.js funciona lanzando internamente — nunca
  // se llama dentro de este try, o el catch de abajo lo interceptaría
  // como si fuera un error real.
  try {
    const { tokens } = await client.getToken(code);
    client.setCredentials(tokens);
    refreshToken = tokens.refresh_token;

    const oauth2 = google.oauth2({ version: "v2", auth: client });
    const { data: userinfo } = await oauth2.userinfo.get();
    email = userinfo.email ?? null;
  } catch (err) {
    redirect(
      "/dashboard/integrations?error=" + encodeURIComponent((err as Error).message)
    );
  }

  if (!refreshToken) {
    redirect(
      "/dashboard/integrations?error=" +
        encodeURIComponent("Google no devolvió un refresh token")
    );
  }

  const { error } = await supabase.from("user_integrations").upsert(
    {
      user_id: userId,
      provider: "google",
      refresh_token: refreshToken,
      scopes: GOOGLE_SCOPES,
      email,
    },
    { onConflict: "user_id,provider" }
  );

  if (error) {
    redirect("/dashboard/integrations?error=" + encodeURIComponent(error.message));
  }

  redirect("/dashboard/integrations");
}
