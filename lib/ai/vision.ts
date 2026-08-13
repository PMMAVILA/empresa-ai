// Extracción estructurada de documentos vía visión (Paso 14, secciones
// 14 y 16 de la especificación). Separado de providers.ts (que solo
// sabe "llamar al modelo") — acá vive el prompt, el parseo y la
// validación, mismo criterio de capas que tool-schema.ts respecto de
// providers.ts.
import { z } from "zod";
import { callGeminiVision } from "./providers";

const extractionSchema = z.object({
  document_type: z.enum(["invoice", "receipt", "contract", "other"]).nullable(),
  provider: z.string().nullable(),
  document_number: z.string().nullable(),
  issue_date: z.string().nullable(),
  due_date: z.string().nullable(),
  currency: z.string().nullable(),
  total: z.number().nullable(),
  confidence_score: z.number().min(0).max(1),
});

export type ExtractedDocumentData = z.infer<typeof extractionSchema>;

const EXTRACTION_PROMPT = `Analizá esta imagen de un documento empresarial (factura, boleta, recibo o contrato).

Devolvé ÚNICAMENTE un objeto JSON (sin markdown, sin texto alrededor) con esta forma exacta:

{
  "document_type": "invoice" | "receipt" | "contract" | "other" | null,
  "provider": string | null,          // nombre del proveedor/emisor que figura en el documento
  "document_number": string | null,   // número de factura/boleta/comprobante
  "issue_date": "YYYY-MM-DD" | null,
  "due_date": "YYYY-MM-DD" | null,
  "currency": string | null,          // código de moneda, ej. "PEN", "USD"
  "total": number | null,             // monto total, solo el número, sin símbolo de moneda
  "confidence_score": number          // tu propia confianza en la extracción, de 0 a 1
}

Si un campo no aparece claramente en el documento o no podés leerlo con confianza, usá null para ese campo en vez de inventar un valor. Nunca completes un dato que no esté realmente en la imagen.`;

// Gemini a veces envuelve el JSON en un bloque ```json — hay que
// pelarlo antes de parsear (mismo tipo de "fuga de formato" que ya se
// vio con el orquestador de chat en Sub-pasada 4/5, safeReply()).
function stripCodeFence(text: string): string {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  return match ? match[1] : text;
}

// Nunca lanza por un resultado "raro" del modelo — un documento
// ilegible o una respuesta que no es JSON válido es un resultado
// legítimo (no un bug), y quien llama tiene que poder mostrar un
// mensaje honesto en vez de un 500.
export async function extractDocumentData(
  imageUrl: string
): Promise<{ success: true; data: ExtractedDocumentData } | { success: false; error: string }> {
  let raw: string;
  try {
    raw = await callGeminiVision(imageUrl, EXTRACTION_PROMPT);
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripCodeFence(raw));
  } catch {
    return {
      success: false,
      error: "El modelo no devolvió un JSON válido — probá con una foto más clara del documento.",
    };
  }

  const result = extractionSchema.safeParse(parsedJson);
  if (!result.success) {
    return {
      success: false,
      error: "La extracción no tuvo la forma esperada — probá de nuevo o cargá los datos a mano.",
    };
  }

  return { success: true, data: result.data };
}
