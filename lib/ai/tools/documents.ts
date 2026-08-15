import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES } from "./helpers";
import { embedQuery, toVectorLiteral } from "../embeddings";

// Paso 16 (búsqueda semántica) — a diferencia de findSuppliers/
// findProducts (que buscan por coincidencia literal con .ilike), esto
// busca por significado vía embeddings: "insumos agrícolas" puede
// encontrar un documento que dice "fertilizante NPK" aunque no
// comparta ninguna palabra.
const findDocumentsSchema = z.object({
  query: z.string().min(1),
});

export const findDocuments: AgentTool<z.infer<typeof findDocumentsSchema>> = {
  name: "find_documents",
  description:
    "Busca documentos (facturas, boletas, contratos) de la organización por significado, no solo por texto literal. Útil para pedidos como 'buscá la factura de la lavandería' o 'documentos de insumos agrícolas'.",
  inputSchema: findDocumentsSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = findDocumentsSchema.parse(input);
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

    const { data: matches, error: rpcError } = await context.supabase.rpc("match_documents", {
      org_id: context.organizationId,
      query_embedding: toVectorLiteral(vector),
      match_count: 5,
    });

    if (rpcError) return { success: false, error: rpcError.message };
    if (!matches || matches.length === 0) {
      return { success: true, data: [] };
    }

    const ids = matches.map((m: { document_id: string }) => m.document_id);
    const { data: documents, error } = await context.supabase
      .from("documents")
      .select("id, document_type, provider, document_number, total, currency, issue_date, notes")
      .in("id", ids);

    if (error) return { success: false, error: error.message };
    return { success: true, data: documents };
  },
};
