// Paso 25 (WhatsApp). Envío de mensajes vía Meta WhatsApp Cloud API
// (oficial). Hoy un solo token (WHATSAPP_ACCESS_TOKEN, el de la app
// de prueba) — cuando haya altas de clientes reales con Embedded
// Signup, cada conexión tendría el suyo propio (fuera de esta pasada).
const GRAPH_API_VERSION = "v21.0";

export async function sendWhatsAppMessage(
  phoneNumberId: string,
  to: string,
  body: string
): Promise<{ success: boolean; error?: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) {
    console.error("[whatsapp] WHATSAPP_ACCESS_TOKEN no configurado");
    return { success: false, error: "WHATSAPP_ACCESS_TOKEN no configurado" };
  }

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      }),
    }
  );

  if (!res.ok) {
    const detail = await res.text();
    console.error("[whatsapp] falló el envío:", res.status, detail);
    return { success: false, error: `Meta Graph API respondió ${res.status}` };
  }

  return { success: true };
}

// WhatsApp no puede mostrar una tabla HTML — se aplana a texto plano
// simple, mismas filas/columnas que ChatResult.table (Sub-pasada 6).
export function tableToText(table: { columns: string[]; rows: Record<string, unknown>[] }): string {
  return table.rows
    .map((row) =>
      table.columns
        .map((col) => `${col}: ${row[col] === null || row[col] === undefined ? "-" : String(row[col])}`)
        .join(" · ")
    )
    .join("\n");
}
