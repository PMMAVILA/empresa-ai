import { z } from "zod";
import { google } from "googleapis";
import type { AgentTool } from "./types";
import { assertRole, WRITE_ROLES } from "./helpers";
import { getUserOAuthClient } from "@/lib/google";

const NOT_CONNECTED_ERROR =
  "Todavía no conectaste tu cuenta de Google — andá a /dashboard/integrations.";

const createEventSchema = z.object({
  title: z.string().min(1),
  startISO: z.string(),
  endISO: z.string(),
  details: z.string().optional(),
});

// Crea de verdad vía Calendar API, usando el OAuth propio del usuario.
export const createCalendarEvent: AgentTool<z.infer<typeof createEventSchema>> = {
  name: "create_calendar_event",
  description: "Crea un evento real en el Google Calendar conectado del usuario.",
  inputSchema: createEventSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = createEventSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const authClient = await getUserOAuthClient(context.supabase, context.userId);
    if (!authClient) return { success: false, error: NOT_CONNECTED_ERROR };

    const calendar = google.calendar({ version: "v3", auth: authClient });

    try {
      const res = await calendar.events.insert({
        calendarId: "primary",
        requestBody: {
          summary: parsed.title,
          description: parsed.details,
          start: { dateTime: parsed.startISO },
          end: { dateTime: parsed.endISO },
        },
      });
      return { success: true, data: { id: res.data.id, htmlLink: res.data.htmlLink } };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  },
};
