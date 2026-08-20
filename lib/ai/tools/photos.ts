import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES } from "./helpers";
import { embedQuery, toVectorLiteral } from "../embeddings";

// Paso 16 (búsqueda semántica) — mismo criterio que find_documents,
// pero sobre fotos (busca por la descripción que el usuario cargó al
// subirlas).
const findPhotosSchema = z.object({
  query: z.string().min(1),
});

export const findPhotos: AgentTool<z.infer<typeof findPhotosSchema>> = {
  name: "find_photos",
  description:
    "Busca fotos de la organización por significado a partir de su descripción — ej. 'fotos de la obra en la sucursal nueva'.",
  inputSchema: findPhotosSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findPhotosSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    let vector: number[];
    try {
      vector = await embedQuery(parsed.query);
    } catch {
      return {
        success: false,
        error: "La búsqueda semántica no está disponible en este momento — probá de nuevo en unos minutos.",
      };
    }

    const { data: matches, error: rpcError } = await context.supabase.rpc("match_photos", {
      org_id: context.organizationId,
      query_embedding: toVectorLiteral(vector),
      match_count: 5,
    });

    if (rpcError) return { success: false, error: rpcError.message };
    if (!matches || matches.length === 0) {
      return { success: true, data: [] };
    }

    const ids = matches.map((m: { photo_id: string }) => m.photo_id);
    const { data: photos, error } = await context.supabase
      .from("photos")
      .select("id, description, file_path")
      .in("id", ids);

    if (error) return { success: false, error: error.message };
    return { success: true, data: photos };
  },
};
