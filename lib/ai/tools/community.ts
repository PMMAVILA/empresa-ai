// Paso 24 (Comunidad empresarial). A diferencia del resto de
// lib/ai/tools/, estas herramientas NO leen ni escriben nada scoped a
// context.organizationId — la comunidad es un espacio totalmente
// separado del entorno privado de cada empresa (secciones 25-27 de la
// spec). Se sigue llamando assertRole con context.organizationId solo
// como prueba de que quien pide esto es un usuario real y logueado de
// la app, no para filtrar datos por esa organización.
import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES } from "./helpers";

const CATEGORIES = [
  "comercio",
  "restaurantes",
  "servicios",
  "construccion",
  "tecnologia",
  "salud",
  "agro",
  "otro",
] as const;

const createCommunityPostSchema = z.object({
  category: z.enum(CATEGORIES),
  type: z.enum(["question", "recommendation", "experience"]),
  title: z.string().min(1),
  body: z.string().min(1),
});

export const createCommunityPost: AgentTool<z.infer<typeof createCommunityPostSchema>> = {
  name: "create_community_post",
  description:
    "Publica una pregunta, recomendación o experiencia en la comunidad empresarial — visible para cualquier usuario de la plataforma, de cualquier organización. Nunca incluyas datos privados de la organización acá (nombres de clientes, montos, etc.) — solo lo que la persona pidió explícitamente compartir.",
  inputSchema: createCommunityPostSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = createCommunityPostSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase
      .from("community_posts")
      .insert(parsed)
      .select("id, category, type, title, body, author_name, created_at")
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const findCommunityPostsSchema = z.object({
  category: z.enum(CATEGORIES).optional(),
  type: z.enum(["question", "recommendation", "experience"]).optional(),
  query: z.string().optional(),
});

export const findCommunityPosts: AgentTool<z.infer<typeof findCommunityPostsSchema>> = {
  name: "find_community_posts",
  description:
    "Busca publicaciones de la comunidad empresarial (preguntas, recomendaciones, experiencias) por categoría, tipo o palabra clave. Usala cuando el pedido no se resuelva con datos propios de la organización (ej. 'qué proveedor de X me recomiendan').",
  inputSchema: findCommunityPostsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findCommunityPostsSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let q = context.supabase
      .from("community_posts")
      .select("id, category, type, title, body, author_name, created_at")
      .order("created_at", { ascending: false })
      .limit(10);

    if (parsed.category) q = q.eq("category", parsed.category);
    if (parsed.type) q = q.eq("type", parsed.type);
    if (parsed.query) q = q.or(`title.ilike.%${parsed.query}%,body.ilike.%${parsed.query}%`);

    const { data, error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};

const replyToCommunityPostSchema = z.object({
  post_id: z.string().uuid(),
  body: z.string().min(1),
});

export const replyToCommunityPost: AgentTool<z.infer<typeof replyToCommunityPostSchema>> = {
  name: "reply_to_community_post",
  description: "Responde una publicación de la comunidad empresarial, dado su post_id.",
  inputSchema: replyToCommunityPostSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = replyToCommunityPostSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data, error } = await context.supabase
      .from("community_replies")
      .insert(parsed)
      .select("id, post_id, body, author_name, created_at")
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data };
  },
};
