"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sanitizeHtml from "sanitize-html";
import { createClient } from "@/lib/supabase/server";

// Cubre lo que arma el editor (SignatureEditor.tsx — negrita, itálica,
// color, fuente, tamaño, imágenes) y lo típico de una firma armada en
// otro lado y pegada con "Importar HTML" (tablas para maquetar,
// listas). Esta firma se reinyecta tal cual en cada correo real que
// se manda desde la cuenta, así que se sanea acá (al guardar) — no se
// confía en que el editor, o un HTML pegado a mano, nunca traiga algo
// raro. sanitize-html saca scripts/eventos/protocolos peligrosos (ej.
// "javascript:") por más que el tag/atributo esté en la lista.
//
// Antes usaba isomorphic-dompurify (jsdom) — bug real encontrado en
// producción (Vercel, Linux; no se reproducía en Windows local):
// jsdom depende de html-encoding-sniffer, que a su vez hace un
// require() de un paquete que es puro ESM ("@exodus/bytes"), algo que
// Node no permite pase lo que pase con el bundler. sanitize-html usa
// htmlparser2 (parser puro en JS, sin DOM real), evita el problema de
// raíz en vez de esquivarlo.
const SIGNATURE_SANITIZE_CONFIG: sanitizeHtml.IOptions = {
  allowedTags: [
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
  allowedAttributes: {
    "*": [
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
  },
  // Por defecto sanitize-html rechaza "data:" en src — hace falta
  // habilitarlo explícitamente para no perder las imágenes incrustadas
  // en base64 (ej. firmas exportadas de Outlook/Gmail como un solo
  // archivo .html).
  allowedSchemesByTag: { img: ["data", "http", "https"] },
};

// Reemplaza a connectWhatsApp/disconnectWhatsApp (WhatsApp bloqueado
// por Meta, Baileys descartado por riesgo de baneo — ver README).
// Telegram no tiene un dato como "wa_id"/"phone_number_id" para pegar
// a mano — se genera un código de un solo uso (telegram_link_codes,
// vence en 15 min) y se arma el deep-link https://t.me/<bot>?start=<code>;
// app/api/telegram/webhook/route.ts lo consume cuando el usuario toca
// "Iniciar" en Telegram.
export async function generateTelegramLink(formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  const orgId = (formData.get("organization_id") as string) || "";

  // A dónde volver con el código. Existe porque el panel de Telegram
  // también se muestra dentro de Preferencias de una organización
  // (donde el contexto ya está dado y no hace falta elegirla): sin
  // esto, conectar desde ahí te sacaba a la pantalla de nivel de
  // cuenta. Nada del flujo de Telegram cambia — sigue siendo el mismo
  // código de un solo uso y el mismo deep-link.
  //
  // Se acepta sólo una ruta interna: `redirect_to` llega en el
  // formulario, así que una página cualquiera podría postear acá con
  // un destino externo y usar esto como redirección abierta. Un "//"
  // al principio también sale del sitio (es una URL protocol-relative).
  const pedido = (formData.get("redirect_to") as string) || "";
  const volverA =
    pedido.startsWith("/") && !pedido.startsWith("//") ? pedido : "/dashboard/integrations";

  if (!orgId) {
    redirect(volverA + "?error=" + encodeURIComponent("Elegí una organización"));
  }

  const { data: linkCode, error } = await supabase
    .from("telegram_link_codes")
    .insert({ user_id: userId, organization_id: orgId })
    .select("code")
    .single();

  if (error) {
    redirect(volverA + "?error=" + encodeURIComponent(error.message));
  }

  redirect(`${volverA}?telegram_code=${linkCode!.code}`);
}

export async function disconnectTelegram() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  await supabase.from("telegram_connections").delete().eq("user_id", userId);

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

  const raw = (formData.get("signature") as string) || "";
  const sanitized = sanitizeHtml(raw, SIGNATURE_SANITIZE_CONFIG).trim();
  // El editor vacío manda "<p></p>" — eso no es una firma real.
  const hasContent = sanitized.replace(/<[^>]*>/g, "").trim().length > 0 || /<img\b/i.test(sanitized);
  const signature = hasContent ? sanitized : null;

  await supabase
    .from("profiles")
    .update({ email_signature: signature })
    .eq("id", userId);

  revalidatePath("/dashboard/integrations");
}
