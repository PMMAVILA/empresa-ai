// Conexiones a los cuatro modelos del diseño multi-modelo (mismo
// patrón que crysis/lib/providers.ts). El orquestador decide si
// ejecutar una herramienta real o enrutar a Groq/Nemotron/Gemini para
// charla o preguntas generales.
import type { ChatMessage } from "./provider";
import { toGroqTools, toGeminiTools, type OpenAITool } from "./tool-schema";

type ToolChoice = "required" | "auto" | "none";

/**
 * No hay ninguna clave de proveedor cargada.
 *
 * Se distingue del resto de los fallos a propósito: "todos los
 * proveedores fallaron" es transitorio y tiene sentido reintentar,
 * pero esto no se arregla solo — falta configuración. Tratarlos igual
 * dejaba al usuario reintentando para siempre contra un mensaje que
 * decía "probá en unos minutos".
 */
export class SinProveedoresConfigurados extends Error {
  constructor() {
    super("No hay ninguna clave de proveedor de IA configurada.");
    this.name = "SinProveedoresConfigurados";
  }
}

// Ninguno de los fetch() de acá tenía timeout — si un proveedor se
// queda colgado (sin responder, no un error, directamente sin
// contestar) toda la cadena de failover se congela esperándolo para
// siempre en vez de pasar al siguiente. Se vio en vivo: el chat
// "pensando" sin parar. AbortSignal.timeout() corta la espera y deja
// que el catch de cada llamada haga su trabajo normal.
const PROVIDER_TIMEOUT_MS = 20_000;

// La visión (OCR) es más lenta que un chat normal — procesar una
// imagen real tarda más que generar texto.
const VISION_TIMEOUT_MS = 30_000;

// Forma normalizada de la decisión del orquestador, sin importar cuál
// de los tres proveedores terminó respondiendo.
type OrchestratorMessage = {
  content: string | null;
  tool_calls?: { function: { name: string; arguments: string } }[];
};

async function chatOpenAICompatible(
  url: string,
  apiKey: string,
  model: string,
  system: string,
  messages: ChatMessage[],
  extra: Record<string, unknown> = {}
) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, ...messages],
      ...extra,
    }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`${url} respondió ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

// Groq — llama-3.3-70b-versatile. Charla rápida y cotidiana.
export async function callGroq(system: string, messages: ChatMessage[]) {
  const data = await chatOpenAICompatible(
    "https://api.groq.com/openai/v1/chat/completions",
    process.env.GROQ_API_KEY!,
    process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
    system,
    messages
  );
  return data.choices?.[0]?.message?.content ?? "";
}

// NVIDIA NIM — Nemotron. Razonamiento técnico e instrucciones complejas.
export async function callNemotron(system: string, messages: ChatMessage[]) {
  const data = await chatOpenAICompatible(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    process.env.NVIDIA_API_KEY!,
    process.env.NEMOTRON_MODEL!,
    system,
    messages
  );
  return data.choices?.[0]?.message?.content ?? "";
}

// Google AI Studio — Gemini. Conocimiento general y contexto largo.
export async function callGemini(system: string, messages: ChatMessage[]) {
  const model = process.env.GEMINI_MODEL || "gemini-3.6-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini respondió ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

// Texto libre con failover (Paso 19, reportes con storytelling) — a
// diferencia de embeddings (Paso 16), acá SÍ tiene sentido alternar
// entre proveedores: no hay problema de "espacio vectorial", cualquiera
// de los tres redacta igual de bien. Mismo criterio de failover que
// callVisionWithFailover: intenta cada uno en orden, solo lanza si
// todos fallan.
export async function callTextWithFailover(system: string, prompt: string): Promise<string> {
  const messages: ChatMessage[] = [{ role: "user", content: prompt }];
  const chain: [string, () => Promise<string>][] = [
    ["Groq", () => callGroq(system, messages)],
    ["Gemini", () => callGemini(system, messages)],
    ["Nemotron", () => callNemotron(system, messages)],
  ];
  let lastError: unknown;
  for (const [name, fn] of chain) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      console.error(`Texto: ${name} falló, probando el siguiente.`, err);
    }
  }
  throw lastError;
}

// Gemini vision (Paso 14, OCR/visión) — implementa AIProvider.vision()
// de lib/ai/provider.ts. Reutiliza GEMINI_API_KEY, sin cuenta ni
// tarjeta nueva (mismo criterio de "gratis sin tarjeta" que descartó
// Cerebras/SambaNova en Sub-pasada 4). La API de Gemini no acepta una
// URL externa arbitraria como imagen (solo `fileData` con un URI
// propio de Google, o `inlineData` en base64) — por eso acá se
// descarga el archivo desde la signed URL de Storage y se manda como
// base64. El archivo nunca sale de este servidor hacia otro lado más
// que Gemini.
async function fetchAsBase64(url: string): Promise<{ data: string; mimeType: string }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(VISION_TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`No se pudo descargar el archivo para OCR: ${res.status}`);
  }
  const mimeType = res.headers.get("content-type") || "image/jpeg";
  const bytes = await res.arrayBuffer();
  return { data: Buffer.from(bytes).toString("base64"), mimeType };
}

export async function callGeminiVision(imageUrl: string, prompt: string): Promise<string> {
  const { data, mimeType } = await fetchAsBase64(imageUrl);
  const model = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || "gemini-3.6-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }, { inlineData: { mimeType, data } }],
          },
        ],
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini vision respondió ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p: { text?: string }) => p.text ?? "").join("");
}

// Respaldo de callGeminiVision. Probado empíricamente contra 4
// modelos de visión gratis de NVIDIA (90B: nunca responde a tiempo,
// ni con 60s; 11B: responde rápido pero se niega a leer facturas en
// español — "no puedo leer ese idioma"; phi-3-vision: no disponible
// para esta cuenta, 404; nemotron-nano-12b-v2-vl: no recibe bien la
// imagen en ningún formato probado) — ninguno sirve como respaldo
// real. google/gemma-4-26b-a4b-it:free por OpenRouter sí: coherente,
// ~4s, sin rechazos. Es el mismo modelo que ya se había evaluado como
// alternativa para el orquestador de chat (Sub-pasada 4) — acá se usa
// solo para el respaldo de OCR, que es mucho menos frecuente que el
// chat, así que el cupo compartido de OpenRouter (50/día) alcanza.
export async function callOpenRouterVision(
  imageUrl: string,
  prompt: string,
  model = process.env.OPENROUTER_VISION_MODEL || "google/gemma-4-26b-a4b-it:free"
): Promise<string> {
  const { data, mimeType } = await fetchAsBase64(imageUrl);
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${data}` } },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`OpenRouter vision respondió ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  return json.choices?.[0]?.message?.content ?? "";
}

// Punto de entrada único para OCR/visión: intenta Gemini primero, y si
// falla (rate limit, timeout, lo que sea) pasa a un respaldo — mismo
// criterio de resiliencia que callOrchestrator más abajo, para que el
// bug real que se vio en vivo (Gemini sin cupo diario, 20 pedidos)
// no deje sin OCR a la app. Cadena de 3, no 2: se vio en vivo que
// Gemini directo y "google/gemma-...:free" por OpenRouter en realidad
// comparten la MISMA infraestructura de fondo (Google AI Studio) — un
// 429 ahí tira abajo los dos a la vez. El tercer nivel usa un modelo
// de NVIDIA (infraestructura genuinamente distinta) para que un
// respaldo real exista incluso cuando Google entero está saturado.
export async function callVisionWithFailover(imageUrl: string, prompt: string): Promise<string> {
  const chain: [string, () => Promise<string>][] = [
    ["Gemini", () => callGeminiVision(imageUrl, prompt)],
    ["OpenRouter/Google", () => callOpenRouterVision(imageUrl, prompt, "google/gemma-4-26b-a4b-it:free")],
    ["OpenRouter/NVIDIA", () => callOpenRouterVision(imageUrl, prompt, "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free")],
  ];
  let lastError: unknown;
  for (const [name, fn] of chain) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      console.error(`Vision: ${name} falló, probando el siguiente.`, err);
    }
  }
  throw lastError;
}

// Embeddings (Paso 16, búsqueda semántica) — implementa
// AIProvider.embed() de lib/ai/provider.ts. A diferencia de chat/
// visión, ACÁ NO HAY FAILOVER entre proveedores: vectores generados
// por dos modelos distintos viven en espacios matemáticos distintos y
// no son comparables entre sí — mezclarlos en la misma columna
// rompería la búsqueda por similitud coseno de forma silenciosa (sin
// ningún error visible), no es solo un problema de "la columna tiene
// dimensión fija". Un solo proveedor, consistente para documentos,
// fotos, y la query de búsqueda. Si Gemini se queda sin cupo, la
// generación de embedding es best-effort del lado del caller (ver
// lib/ai/embeddings.ts): se loguea, el documento/foto se guarda
// igual, solo no aparece en búsquedas hasta reintentar.
//
// Probado empíricamente (curl real, no asumido): outputDimensionality:
// 768 sí devuelve 768 floats (Matryoshka — no pierde calidad relevante
// frente a la dimensión nativa 3072, e implica un vector/índice más
// liviano). batchEmbedContents devuelve los embeddings en el mismo
// orden que los requests, uno por texto.
const EMBED_TIMEOUT_MS = 20_000;
const EMBED_DIMENSIONS = 768;

export async function callGeminiEmbed(texts: string[]): Promise<number[][]> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: "models/gemini-embedding-001",
          content: { parts: [{ text }] },
          outputDimensionality: EMBED_DIMENSIONS,
        })),
      }),
      signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini embeddings respondió ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return (data.embeddings ?? []).map((e: { values: number[] }) => e.values);
}

// --- Orquestador con tool-calling real, y failover entre proveedores ---
//
// Cada uno de estos tres tiene su propia cuota (API/cuenta propia,
// nada de OpenRouter) — si uno se queda sin cupo o falla, el
// orquestador pasa al siguiente sin que el cliente note nada. Orden
// por eficiencia medida (velocidad + confiabilidad empírica):
// Groq primero, Nemotron (NVIDIA directo) segundo, Gemini tercero.

async function callGroqOrchestrator(
  system: string,
  messages: ChatMessage[],
  tools: OpenAITool[],
  toolChoice: ToolChoice
): Promise<OrchestratorMessage> {
  const data = await chatOpenAICompatible(
    "https://api.groq.com/openai/v1/chat/completions",
    process.env.GROQ_API_KEY!,
    process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
    system,
    messages,
    { tools: toGroqTools(tools), tool_choice: toolChoice }
  );
  return data.choices?.[0]?.message ?? { content: null };
}

async function callNemotronOrchestrator(
  system: string,
  messages: ChatMessage[],
  tools: OpenAITool[],
  toolChoice: ToolChoice
): Promise<OrchestratorMessage> {
  const data = await chatOpenAICompatible(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    process.env.NVIDIA_API_KEY!,
    process.env.NEMOTRON_MODEL!,
    system,
    messages,
    { tools, tool_choice: toolChoice }
  );
  return data.choices?.[0]?.message ?? { content: null };
}

async function callMistralOrchestrator(
  system: string,
  messages: ChatMessage[],
  tools: OpenAITool[],
  toolChoice: ToolChoice
): Promise<OrchestratorMessage> {
  const data = await chatOpenAICompatible(
    "https://api.mistral.ai/v1/chat/completions",
    process.env.MISTRAL_API_KEY!,
    process.env.MISTRAL_MODEL || "mistral-large-latest",
    system,
    messages,
    { tools, tool_choice: toolChoice }
  );
  return data.choices?.[0]?.message ?? { content: null };
}

const GEMINI_MODE: Record<ToolChoice, string> = {
  required: "ANY",
  auto: "AUTO",
  none: "NONE",
};

async function callGeminiOrchestrator(
  system: string,
  messages: ChatMessage[],
  tools: OpenAITool[],
  toolChoice: ToolChoice
): Promise<OrchestratorMessage> {
  const model = process.env.GEMINI_MODEL || "gemini-3.6-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        tools: toGeminiTools(tools),
        tool_config: { function_calling_config: { mode: GEMINI_MODE[toolChoice] } },
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini respondió ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const functionCalls = parts
    .filter((p: { functionCall?: unknown }) => p.functionCall)
    .map((p: { functionCall: { name: string; args: Record<string, unknown> } }) => ({
      function: {
        name: p.functionCall.name,
        arguments: JSON.stringify(p.functionCall.args ?? {}),
      },
    }));
  const text = parts
    .filter((p: { text?: string }) => typeof p.text === "string")
    .map((p: { text: string }) => p.text)
    .join("");
  return {
    content: text || null,
    tool_calls: functionCalls.length ? functionCalls : undefined,
  };
}

// Punto de entrada único: intenta cada proveedor en orden y usa el
// primero que responda. Solo se propaga un error si todos fallan —
// ahí el llamador (la ruta del chat) corta con un mensaje honesto,
// sin inventar una confirmación.
export async function callOrchestrator(
  system: string,
  messages: ChatMessage[],
  tools: OpenAITool[],
  toolChoice: ToolChoice = "required"
): Promise<OrchestratorMessage> {
  // Orden ajustado con evidencia real de hoy: Groq viene fallando por
  // cupo diario agotado (falla rápido, no cuesta casi nada) y
  // Nemotron viene tardando el timeout completo (20s) en cada
  // intento — con Nemotron en tercer lugar en vez de segundo, ese
  // costo se paga solo como último recurso en vez de en cada pedido.
  // Cada entrada declara cómo saber si está configurada. Sin esto, un
  // proveedor sin clave igual salía a la red con "Bearer undefined":
  // cuatro llamadas externas garantizadas a fallar en cada pedido.
  const chain: [string, typeof callGroqOrchestrator, boolean][] = [
    ["Groq", callGroqOrchestrator, !!process.env.GROQ_API_KEY],
    ["Gemini", callGeminiOrchestrator, !!process.env.GEMINI_API_KEY],
    ["Mistral", callMistralOrchestrator, !!process.env.MISTRAL_API_KEY],
    [
      "Nemotron",
      callNemotronOrchestrator,
      !!(process.env.NVIDIA_API_KEY && process.env.NEMOTRON_MODEL),
    ],
  ];

  const disponibles = chain.filter(([, , configurado]) => configurado);
  if (disponibles.length === 0) {
    throw new SinProveedoresConfigurados();
  }

  let lastError: unknown;
  for (const [name, fn] of disponibles) {
    try {
      const result = await fn(system, messages, tools, toolChoice);
      console.log(`[chat] orquestador respondió: ${name}`);
      return result;
    } catch (err) {
      lastError = err;
      console.error(`Orquestador: ${name} falló, probando el siguiente.`, err);
    }
  }
  throw lastError;
}
