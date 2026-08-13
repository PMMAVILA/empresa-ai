import { google } from "googleapis";
import type { SupabaseClient } from "@supabase/supabase-js";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/userinfo.email",
];

export function getAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

// Arma el cliente OAuth con el refresh_token guardado del usuario. Si
// todavía no conectó su cuenta, devuelve null — cada herramienta
// decide cómo responder ese caso (mensaje claro, no un error feo).
export async function getUserOAuthClient(
  supabase: SupabaseClient,
  userId: string
) {
  const { data } = await supabase
    .from("user_integrations")
    .select("refresh_token")
    .eq("user_id", userId)
    .eq("provider", "google")
    .single();

  if (!data) return null;

  const client = getAuthClient();
  client.setCredentials({ refresh_token: data.refresh_token });
  return client;
}
