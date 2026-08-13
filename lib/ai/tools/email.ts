import { z } from "zod";
import { google } from "googleapis";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";
import { getUserOAuthClient } from "@/lib/google";

const NOT_CONNECTED_ERROR =
  "Todavía no conectaste tu cuenta de Google — andá a /dashboard/integrations.";

// Los headers de un email (a diferencia del cuerpo) tienen que ser
// ASCII puro por estándar (RFC 2822) — un acento suelto en UTF-8 en
// el Subject se interpreta mal en el cliente de correo (mojibake tipo
// "cotizaciÃ³n"). RFC 2047 define el formato "encoded-word" para
// meter texto no-ASCII en un header de forma segura.
function encodeMimeHeader(text: string) {
  if (/^[\x00-\x7F]*$/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, "utf-8").toString("base64")}?=`;
}

const sendEmailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

// Envía de verdad vía Gmail API, usando el OAuth propio del usuario
// (no una cuenta fija como en Crysis).
export const sendEmail: AgentTool<z.infer<typeof sendEmailSchema>> = {
  name: "send_email",
  description: "Envía un correo real desde la cuenta de Gmail conectada del usuario.",
  inputSchema: sendEmailSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = sendEmailSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const authClient = await getUserOAuthClient(context.supabase, context.userId);
    if (!authClient) return { success: false, error: NOT_CONNECTED_ERROR };

    const gmail = google.gmail({ version: "v1", auth: authClient });
    const raw = Buffer.from(
      `To: ${parsed.to}\r\nSubject: ${encodeMimeHeader(parsed.subject)}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${parsed.body}`
    ).toString("base64url");

    try {
      const res = await gmail.users.messages.send({
        userId: "me",
        requestBody: { raw },
      });
      return { success: true, data: { id: res.data.id } };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  },
};

const listRecentEmailsSchema = z.object({
  // z.coerce porque puede llegar como string (ej. desde un form HTML)
  // además de un número real (ej. desde el agente).
  max_results: z.coerce.number().min(1).max(25).optional(),
});

// Solo lectura (scope gmail.readonly) — trae metadata liviana, no baja
// el cuerpo completo de cada correo.
export const listRecentEmails: AgentTool<z.infer<typeof listRecentEmailsSchema>> = {
  name: "list_recent_emails",
  description:
    "Lista los últimos correos recibidos en la cuenta de Gmail conectada del usuario (remitente, asunto, fecha, resumen breve).",
  inputSchema: listRecentEmailsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = listRecentEmailsSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const authClient = await getUserOAuthClient(context.supabase, context.userId);
    if (!authClient) return { success: false, error: NOT_CONNECTED_ERROR };

    const gmail = google.gmail({ version: "v1", auth: authClient });

    try {
      const list = await gmail.users.messages.list({
        userId: "me",
        maxResults: parsed.max_results ?? 10,
      });
      const messages = list.data.messages ?? [];

      const details = await Promise.all(
        messages.map(async (m) => {
          const msg = await gmail.users.messages.get({
            userId: "me",
            id: m.id!,
            format: "metadata",
            metadataHeaders: ["From", "Subject", "Date"],
          });
          const headers = msg.data.payload?.headers ?? [];
          const get = (name: string) =>
            headers.find((h) => h.name === name)?.value ?? "";
          return {
            id: m.id,
            from: get("From"),
            subject: get("Subject"),
            date: get("Date"),
            snippet: msg.data.snippet,
          };
        })
      );

      return { success: true, data: details };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  },
};
