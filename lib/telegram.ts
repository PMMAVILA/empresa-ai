// Reemplaza a lib/whatsapp.ts (borrado) — mismo rol, canal de
// mensajería del asistente. Telegram Bot API: oficial, 100% gratis,
// sin límite de mensajes, sin el riesgo de baneo que tiene un cliente
// no oficial de WhatsApp (Baileys, descartado — ver README). WhatsApp
// quedó bloqueado por una apelación de cuenta en Meta sin fecha cierta.
const TELEGRAM_API = "https://api.telegram.org";

export async function sendTelegramMessage(
  chatId: string,
  text: string
): Promise<{ success: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("[telegram] TELEGRAM_BOT_TOKEN no configurado");
    return { success: false, error: "TELEGRAM_BOT_TOKEN no configurado" };
  }

  const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });

  if (!res.ok) {
    const detail = await res.text();
    console.error("[telegram] falló el envío:", res.status, detail);
    return { success: false, error: `Telegram API respondió ${res.status}` };
  }

  return { success: true };
}
