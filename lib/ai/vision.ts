// Extracción estructurada de documentos vía visión (Paso 14, secciones
// 14 y 16 de la especificación). Separado de providers.ts (que solo
// sabe "llamar al modelo") — acá vive el prompt, el parseo y la
// validación, mismo criterio de capas que tool-schema.ts respecto de
// providers.ts.
import { z } from "zod";
import { callVisionWithFailover } from "./providers";

const lineItemSchema = z.object({
  description: z.string(),
  quantity: z.number().nullable(),
  unit_price: z.number().nullable(),
  subtotal: z.number().nullable(),
});

const extractionSchema = z.object({
  document_type: z.enum(["invoice", "receipt", "contract", "other"]).nullable(),
  provider: z.string().nullable(),
  provider_tax_id: z.string().nullable(),
  provider_phone: z.string().nullable(),
  provider_email: z.string().nullable(),
  provider_address: z.string().nullable(),
  document_number: z.string().nullable(),
  issue_date: z.string().nullable(),
  issue_time: z.string().nullable(),
  due_date: z.string().nullable(),
  currency: z.string().nullable(),
  total: z.number().nullable(),
  items: z.array(lineItemSchema).nullable(),
  confidence_score: z.number().min(0).max(1),
});

export type ExtractedDocumentData = z.infer<typeof extractionSchema>;

const EXTRACTION_PROMPT = `Analizá esta imagen de un documento empresarial (factura, boleta, recibo o contrato).

Devolvé ÚNICAMENTE un objeto JSON (sin markdown, sin texto alrededor) con esta forma exacta:

{
  "document_type": "invoice" | "receipt" | "contract" | "other" | null,
  "provider": string | null,          // nombre del proveedor/emisor que figura en el documento
  "provider_tax_id": string | null,   // RUC/DNI/CUIT del proveedor/emisor (no del cliente)
  "provider_phone": string | null,    // teléfono del proveedor/emisor, si figura
  "provider_email": string | null,    // email del proveedor/emisor, si figura
  "provider_address": string | null,  // dirección física del proveedor/emisor, si figura
  "document_number": string | null,   // número de factura/boleta/comprobante
  "issue_date": "YYYY-MM-DD" | null,
  "issue_time": "HH:MM" | null,       // hora de emisión si el documento la muestra (formato 24h), si no null
  "due_date": "YYYY-MM-DD" | null,
  "currency": string | null,          // código de moneda, ej. "PEN", "USD"
  "total": number | null,             // monto total, solo el número, sin símbolo de moneda
  "items": [                          // cada producto/servicio de la lista del documento, o null si no hay lista de líneas
    {
      "description": string,
      "quantity": number | null,
      "unit_price": number | null,
      "subtotal": number | null
    }
  ] | null,
  "confidence_score": number          // tu propia confianza en la extracción, de 0 a 1
}

IMPORTANTE sobre quién es el proveedor: en una factura/boleta peruana
típica hay DOS empresas mencionadas, y es fácil confundirlas:
1) El PROVEEDOR/EMISOR — quien EMITE el documento y cobra. Su nombre y
   logo aparecen en el ENCABEZADO (arriba, generalmente a la
   izquierda), y su RUC suele estar en un recuadro separado cerca de
   "FACTURA ELECTRÓNICA" o "BOLETA DE VENTA" (arriba, a la derecha).
2) El CLIENTE — a quien se le factura. Sus datos casi siempre
   aparecen etiquetados como "RAZÓN SOCIAL:", "RUC:" o "DIRECCIÓN:"
   DENTRO DEL CUERPO del documento (no en el encabezado).
"provider"/"provider_tax_id"/"provider_address" son SIEMPRE los datos
del punto 1 (el emisor del encabezado) — NUNCA los datos que aparecen
junto a la etiqueta "RAZÓN SOCIAL:" en el cuerpo, esos son del
cliente y hay que ignorarlos para estos campos.

IMPORTANTE sobre fechas: las fechas en estos documentos casi siempre están
escritas en formato día/mes/año (DD/MM/YYYY o DD/MM/YY) — el estándar en
Perú y Latinoamérica, NO mes/día/año como en Estados Unidos. Por ejemplo
"19/05/26" significa 19 de mayo de 2026, no el 26 de mayo. Fijate bien
cuál número es el día (1-31) y cuál el mes (1-12) antes de convertir a
"YYYY-MM-DD" — si el primer número es mayor a 12, tiene que ser el día.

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
    raw = await callVisionWithFailover(imageUrl, EXTRACTION_PROMPT);
  } catch (err) {
    // Nunca mostrar el mensaje técnico crudo (excepciones en inglés,
    // códigos HTTP, nombres de proveedor) — acá se cae toda la cadena
    // de failover (los 3 proveedores fallaron), casi siempre por
    // saturación/rate-limit externo momentáneo, no por un bug nuestro.
    // El detalle técnico queda en el log del servidor para debug.
    console.error("[vision] los 3 proveedores fallaron:", err);
    return {
      success: false,
      error: "No se pudo leer el documento en este momento (los servicios de IA están saturados) — probá de nuevo en unos minutos.",
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripCodeFence(raw));
  } catch {
    console.error("[vision] respuesta no era JSON válido:", raw);
    return {
      success: false,
      error: "El modelo no devolvió un JSON válido — probá con una foto más clara del documento.",
    };
  }

  const result = extractionSchema.safeParse(parsedJson);
  if (!result.success) {
    console.error("[vision] JSON con forma inesperada:", JSON.stringify(parsedJson), result.error.message);
    return {
      success: false,
      error: "La extracción no tuvo la forma esperada — probá de nuevo o cargá los datos a mano.",
    };
  }

  return { success: true, data: result.data };
}
