import { createServiceClient } from "@/lib/supabase/service";
import { sendTelegramMessage } from "@/lib/telegram";
import { tableToText } from "@/lib/chat-format";
import { handleChat } from "../../org/[id]/chat/route";
import type { ChatMessage } from "@/lib/ai/provider";
import { checkUsageLimit, incrementUsage } from "@/lib/freemium/check";

// Reemplaza a app/api/whatsapp/webhook/route.ts (WhatsApp bloqueado
// por Meta, Baileys descartado por riesgo de baneo — ver README).
// Telegram no tiene handshake de verificación por GET como Meta — la
// URL del webhook se registra una sola vez llamando a setWebhook
// directo (ver .env.local.example), no hace falta manejarlo acá.
interface TelegramWebhookPayload {
  message?: {
    chat?: { id?: number };
    text?: string;
  };
}

export async function POST(req: Request) {
  const payload = (await req.json()) as TelegramWebhookPayload;

  const chatId = payload.message?.chat?.id;
  const text = payload.message?.text;

  // Eventos que no traen texto (ej. sticker, foto sin caption) — no
  // hay nada que responder.
  if (!chatId || !text) {
    return Response.json({ ok: true });
  }

  const chatIdStr = String(chatId);
  const supabase = createServiceClient();

  // Deep-link de conexión: /start <code> (ver /dashboard/integrations,
  // generateTelegramLink). Termina acá — no pasa por el agente.
  if (text.startsWith("/start")) {
    const code = text.replace("/start", "").trim();

    if (!code) {
      await sendTelegramMessage(
        chatIdStr,
        "Para conectar tu cuenta, generá el link desde /dashboard/integrations en Empresa AI y tocá el botón — no escribas /start a mano."
      );
      return Response.json({ ok: true });
    }

    const { data: linkCode } = await supabase
      .from("telegram_link_codes")
      .select("user_id, organization_id, expires_at")
      .eq("code", code)
      .maybeSingle();

    if (!linkCode || new Date(linkCode.expires_at) < new Date()) {
      await sendTelegramMessage(
        chatIdStr,
        "Ese link ya venció (dura 15 minutos). Generá uno nuevo desde /dashboard/integrations."
      );
      return Response.json({ ok: true });
    }

    const { error } = await supabase.from("telegram_connections").upsert(
      { user_id: linkCode.user_id, organization_id: linkCode.organization_id, chat_id: chatIdStr },
      { onConflict: "chat_id" }
    );

    if (error) {
      await sendTelegramMessage(chatIdStr, "Hubo un error conectando tu cuenta. Probá de nuevo en unos minutos.");
      return Response.json({ ok: true });
    }

    await supabase.from("telegram_link_codes").delete().eq("code", code);
    await sendTelegramMessage(chatIdStr, "¡Listo! Ya conectaste tu Telegram a Empresa AI.");
    return Response.json({ ok: true });
  }

  // La identidad real se valida ACÁ, antes de tocar cualquier otro
  // dato — mismo nivel de confianza que una sesión de navegador válida
  // (ver lib/supabase/service.ts).
  const { data: connection } = await supabase
    .from("telegram_connections")
    .select("user_id, organization_id")
    .eq("chat_id", chatIdStr)
    .maybeSingle();

  if (!connection) {
    await sendTelegramMessage(
      chatIdStr,
      "Todavía no vinculé este chat a ninguna cuenta de Empresa AI. Conectalo desde /dashboard/integrations con la sesión de tu usuario."
    );
    return Response.json({ ok: true });
  }

  const { user_id: userId, organization_id: organizationId } = connection;

  // Paso 23 (Freemium): mismo chequeo que el chat web, antes de gastar
  // la llamada real al proveedor de IA.
  const usage = await checkUsageLimit(supabase, organizationId, "ai_message");
  if (!usage.allowed) {
    await sendTelegramMessage(chatIdStr, usage.reason!);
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
    console.error("[telegram] no se pudo guardar el historial (best-effort):", err);
  }

  const replyText = result.table
    ? `${result.reply}\n\n${tableToText(result.table)}`
    : result.reply;

  await sendTelegramMessage(chatIdStr, replyText);

  return Response.json({ ok: true });
}
