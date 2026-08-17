import { createServiceClient } from "@/lib/supabase/service";
import { sendWhatsAppMessage, tableToText } from "@/lib/whatsapp";
import { handleChat } from "../../org/[id]/chat/route";
import type { ChatMessage } from "@/lib/ai/provider";
import { checkUsageLimit, incrementUsage } from "@/lib/freemium/check";

// Paso 25 (WhatsApp). Meta hace este handshake una sola vez al guardar
// la URL del webhook en su dashboard — hay que responder el challenge
// tal cual si el verify token coincide.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge ?? "", { status: 200 });
  }

  return new Response("Forbidden", { status: 403 });
}

interface WhatsAppWebhookPayload {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: { from?: string; text?: { body?: string } }[];
      };
    }[];
  }[];
}

export async function POST(req: Request) {
  const payload = (await req.json()) as WhatsAppWebhookPayload;

  const value = payload.entry?.[0]?.changes?.[0]?.value;
  const message = value?.messages?.[0];
  const phoneNumberId = value?.metadata?.phone_number_id;
  const from = message?.from;
  const text = message?.text?.body;

  // Eventos que no son un mensaje de texto entrante (ej. confirmación
  // de lectura, estado de entrega) — no hay nada que responder.
  if (!message || !from || !text || !phoneNumberId) {
    return Response.json({ ok: true });
  }

  const supabase = createServiceClient();

  // La identidad real se valida ACÁ, antes de tocar cualquier otro
  // dato — mismo nivel de confianza que una sesión de navegador válida
  // (ver lib/supabase/service.ts).
  const { data: connection } = await supabase
    .from("whatsapp_connections")
    .select("user_id, organization_id")
    .eq("wa_id", from)
    .maybeSingle();

  if (!connection) {
    await sendWhatsAppMessage(
      phoneNumberId,
      from,
      "Todavía no vinculé este número a ninguna cuenta de Empresa AI. " +
        "Conectalo desde /dashboard/integrations con la sesión de tu usuario."
    );
    return Response.json({ ok: true });
  }

  const { user_id: userId, organization_id: organizationId } = connection;

  // Paso 23 (Freemium): mismo chequeo que el chat web, antes de gastar
  // la llamada real al proveedor de IA.
  const usage = await checkUsageLimit(supabase, organizationId, "ai_message");
  if (!usage.allowed) {
    await sendWhatsAppMessage(phoneNumberId, from, usage.reason!);
    return Response.json({ ok: true });
  }

  // Mismo armado de contexto que POST() de app/api/org/[id]/chat/route.ts
  // — duplicado a propósito, no refactor de esa ruta ya probada (Paso 22).
  const { data: org } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", organizationId)
    .single();

  const { data: recentMessages } = await supabase
    .from("chat_messages")
    .select("role, content")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  const cleanHistory: ChatMessage[] = (recentMessages ?? [])
    .slice()
    .reverse()
    .map((m) => ({ role: m.role as ChatMessage["role"], content: m.content }));

  const { data: prefs } = await supabase
    .from("user_preferences")
    .select("default_report_period, alert_expense_threshold")
    .eq("user_id", userId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  let preferencesNote = "";
  if (prefs?.default_report_period) {
    preferencesNote += `\nPreferencia del usuario: cuando pida un reporte sin especificar el período, usá "${prefs.default_report_period}" como período por defecto.`;
  }
  if (prefs?.alert_expense_threshold) {
    preferencesNote += `\nPreferencia del usuario: le interesan especialmente los gastos mayores a S/ ${prefs.alert_expense_threshold}.`;
  }

  const result = await handleChat(
    supabase,
    organizationId,
    userId,
    text,
    cleanHistory,
    org?.name ?? "tu organización",
    preferencesNote
  );

  await incrementUsage(supabase, organizationId, "ai_message");

  try {
    await supabase.from("chat_messages").insert([
      { organization_id: organizationId, user_id: userId, role: "user", content: text },
      {
        organization_id: organizationId,
        user_id: userId,
        role: "assistant",
        content: result.reply,
        table_data: result.table ?? null,
      },
    ]);
  } catch (err) {
    console.error("[whatsapp] no se pudo guardar el historial (best-effort):", err);
  }

  const replyText = result.table
    ? `${result.reply}\n\n${tableToText(result.table)}`
    : result.reply;

  await sendWhatsAppMessage(phoneNumberId, from, replyText);

  return Response.json({ ok: true });
}
