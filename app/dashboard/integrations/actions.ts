"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Cubre lo que arma el editor (SignatureEditor.tsx — negrita, itálica,
// color, fuente, tamaño, imágenes) y lo típico de una firma armada en
// otro lado y pegada con "Importar HTML" (tablas para maquetar,
// listas). Esta firma se reinyecta tal cual en cada correo real que
// se manda desde la cuenta, así que se sanea acá (al guardar) — no se
// confía en que el editor, o un HTML pegado a mano, nunca traiga algo
// raro. DOMPurify saca scripts/eventos/protocolos peligrosos (ej.
// "javascript:") por más que el tag/atributo esté en la lista.
const SIGNATURE_SANITIZE_CONFIG = {
  ALLOWED_TAGS: [
    "p",
    "br",
    "b",
    "strong",
    "i",
    "em",
    "span",
    "a",
    "img",
    "div",
    "table",
    "tbody",
    "tr",
    "td",
    "ul",
    "ol",
    "li",
  ],
  ALLOWED_ATTR: [
    "style",
    "href",
    "target",
    "src",
    "alt",
    "width",
    "height",
    "cellpadding",
    "cellspacing",
    "border",
    "align",
  ],
  // Por defecto DOMPurify rechaza "data:" en src (no matchea su
  // ALLOWED_URI_REGEXP) — hace falta habilitarlo explícitamente para
  // no perder las imágenes incrustadas en base64 (ej. firmas
  // exportadas de Outlook/Gmail como un solo archivo .html).
  ADD_DATA_URI_TAGS: ["img"],
};

// Paso 25 (WhatsApp): un usuario vincula su propio número (formato de
// Meta, sin "+" ni espacios, ej. "51999999999") a UNA organización —
// mismo patrón que Google (user_integrations), pero acá hace falta
// también organization_id porque el mensaje entrante va directo a
// handleChat con esa organización como contexto.
export async function connectWhatsApp(formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  const orgId = (formData.get("organization_id") as string) || "";
  const waId = ((formData.get("wa_id") as string) || "").replace(/[^0-9]/g, "");
  const phoneNumberId = (formData.get("phone_number_id") as string) || "";

  if (!orgId || !waId || !phoneNumberId) {
    redirect(
      "/dashboard/integrations?error=" +
        encodeURIComponent("Completá tu número de WhatsApp y el Phone Number ID")
    );
  }

  const { error } = await supabase.from("whatsapp_connections").upsert(
    { user_id: userId, organization_id: orgId, wa_id: waId, phone_number_id: phoneNumberId },
    { onConflict: "wa_id" }
  );

  if (error) {
    redirect("/dashboard/integrations?error=" + encodeURIComponent(error.message));
  }

  revalidatePath("/dashboard/integrations");
}

export async function disconnectWhatsApp() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  await supabase.from("whatsapp_connections").delete().eq("user_id", userId);

  revalidatePath("/dashboard/integrations");
}

export async function disconnectGoogle() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  await supabase
    .from("user_integrations")
    .delete()
    .eq("user_id", userId)
    .eq("provider", "google");

  revalidatePath("/dashboard/integrations");
}

export async function updateSignature(formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  // Import perezoso a propósito: encontrado en vivo que un import
  // estático de "isomorphic-dompurify" (usa jsdom) al tope del archivo
  // se ejecuta apenas Next.js carga esta página (el form la referencia
  // como action), no solo cuando alguien guarda una firma — y jsdom
  // puede comportarse distinto entre Windows (donde se verificó local)
  // y el runtime Linux de Vercel. Cargándolo solo acá, la página nunca
  // depende de que jsdom inicialice bien para renderizar.
  const { default: DOMPurify } = await import("isomorphic-dompurify");
  const raw = (formData.get("signature") as string) || "";
  const sanitized = DOMPurify.sanitize(raw, SIGNATURE_SANITIZE_CONFIG).trim();
  // El editor vacío manda "<p></p>" — eso no es una firma real.
  const hasContent = sanitized.replace(/<[^>]*>/g, "").trim().length > 0 || /<img\b/i.test(sanitized);
  const signature = hasContent ? sanitized : null;

  await supabase
    .from("profiles")
    .update({ email_signature: signature })
    .eq("id", userId);

  revalidatePath("/dashboard/integrations");
}
