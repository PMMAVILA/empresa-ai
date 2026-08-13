import { z } from "zod";
import { google } from "googleapis";
import type { AgentTool, AgentContext } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";
import { getUserOAuthClient } from "@/lib/google";

const NOT_CONNECTED_ERROR =
  "Todavía no conectaste tu cuenta de Google — andá a /dashboard/integrations.";

// El cuerpo que escribe el usuario en el chat es texto plano — hay
// que escaparlo antes de meterlo en un documento HTML (si llegara a
// tener "<" o "&", no se puede interpretar como si fuera markup).
function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// La firma (ya sanitizada al guardarla — ver
// app/dashboard/integrations/actions.ts) se agrega en la despedida
// del cuerpo del correo, tanto en la vista previa (preview_email)
// como en el envío real (send_email) — así lo que se muestra antes de
// confirmar es exactamente lo que se termina mandando. El correo
// entero se compone como HTML porque la firma puede traer negrita,
// color e imágenes.
async function buildHtmlBody(context: AgentContext, plainBody: string) {
  const { data: profile } = await context.supabase
    .from("profiles")
    .select("email_signature")
    .eq("id", context.userId)
    .single();

  const bodyHtml = `<p>${escapeHtml(plainBody).replace(/\n/g, "<br>")}</p>`;
  const signature = profile?.email_signature?.trim();
  return signature ? `${bodyHtml}<br>${signature}` : bodyHtml;
}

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

const PENDING_PREVIEW_MAX_AGE_MS = 15 * 60 * 1000;

// Envía de verdad vía Gmail API, usando el OAuth propio del usuario
// (no una cuenta fija como en Crysis). El prompt del orquestador le
// dice al modelo que nunca llame a esto sin antes mostrar una vista
// previa — pero en una prueba real el modelo igual saltó derecho a
// send_email y mandó el correo sin que el usuario confirmara nada. El
// prompt no alcanza para algo así de importante: acá se exige, en
// código, que exista una vista previa real, guardada en la base por
// preview_email, para ESTOS MISMOS destinatario/asunto/cuerpo, y no
// muy vieja. Se borra después de usarla (uso único — evita un doble
// envío si el usuario confirma dos veces).
export const sendEmail: AgentTool<z.infer<typeof sendEmailSchema>> = {
  name: "send_email",
  description:
    "Envía un correo real desde la cuenta de Gmail conectada del usuario. Nunca la llames sin haber mostrado antes una vista previa con preview_email y haber recibido la confirmación explícita del usuario.",
  inputSchema: sendEmailSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = sendEmailSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data: pending } = await context.supabase
      .from("pending_email_previews")
      .select("to_email, subject, body, created_at")
      .eq("user_id", context.userId)
      .maybeSingle();

    const matches =
      pending &&
      pending.to_email === parsed.to &&
      pending.subject === parsed.subject &&
      pending.body === parsed.body &&
      Date.now() - new Date(pending.created_at).getTime() < PENDING_PREVIEW_MAX_AGE_MS;

    if (!matches) {
      // Este mensaje lo puede terminar leyendo el usuario final tal
      // cual (ver app/api/org/[id]/chat/route.ts) — nada de nombres
      // técnicos de herramientas acá.
      return {
        success: false,
        error:
          "Todavía no te mostré la vista previa de ese correo exacto para que la confirmes — pedime primero que te la muestre.",
      };
    }

    const authClient = await getUserOAuthClient(context.supabase, context.userId);
    if (!authClient) return { success: false, error: NOT_CONNECTED_ERROR };

    const htmlBody = await buildHtmlBody(context, parsed.body);
    const gmail = google.gmail({ version: "v1", auth: authClient });
    const raw = Buffer.from(
      `To: ${parsed.to}\r\nSubject: ${encodeMimeHeader(parsed.subject)}\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${htmlBody}`
    ).toString("base64url");

    try {
      const res = await gmail.users.messages.send({
        userId: "me",
        requestBody: { raw },
      });
      await context.supabase
        .from("pending_email_previews")
        .delete()
        .eq("user_id", context.userId);
      return { success: true, data: { id: res.data.id } };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  },
};

const previewEmailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

// Solo lectura — muestra exactamente lo que send_email mandaría, SIN
// enviarlo. Devuelve el cuerpo en texto plano tal cual lo escribió el
// usuario (no el HTML compuesto) para que el modelo lo describa en
// lenguaje natural sin arriesgarse a repetir etiquetas HTML crudas —
// la firma con formato (si el usuario configuró una) se agrega
// después, solo en el envío real, de forma idéntica siempre.
export const previewEmail: AgentTool<z.infer<typeof previewEmailSchema>> = {
  name: "preview_email",
  description:
    "Arma una vista previa del correo (destinatario, asunto y cuerpo) SIN enviarlo. Usala siempre antes de send_email para que el usuario confirme.",
  inputSchema: previewEmailSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = previewEmailSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data: profile } = await context.supabase
      .from("profiles")
      .select("email_signature")
      .eq("id", context.userId)
      .single();

    // Guarda esta vista previa como "pendiente de confirmación" — es
    // lo único que después habilita a send_email a mandarla de
    // verdad (ver el chequeo en sendEmail más arriba). Sobreescribe
    // cualquier vista previa pendiente anterior: solo puede haber una
    // a la vez por usuario.
    await context.supabase.from("pending_email_previews").upsert({
      user_id: context.userId,
      to_email: parsed.to,
      subject: parsed.subject,
      body: parsed.body,
      created_at: new Date().toISOString(),
    });

    return {
      success: true,
      data: {
        to: parsed.to,
        subject: parsed.subject,
        body: parsed.body,
        signature_included: Boolean(profile?.email_signature),
      },
    };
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
