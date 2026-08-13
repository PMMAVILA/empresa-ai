// Conexiones a los cuatro modelos del diseño multi-modelo (mismo
// patrón que crysis/lib/providers.ts). El orquestador decide si
// ejecutar una herramienta real o enrutar a Groq/Nemotron/Gemini para
// charla o preguntas generales.
import type { ChatMessage } from "./provider";
import { toGroqTools, toGeminiTools, type OpenAITool } from "./tool-schema";

type ToolChoice = "required" | "auto" | "none";

// Ninguno de los fetch() de acá tenía timeout — si un proveedor se
// queda colgado (sin responder, no un error, directamente sin
// contestar) toda la cadena de failover se congela esperándolo para
// siempre en vez de pasar al siguiente. Se vio en vivo: el chat
// "pensando" sin parar. AbortSignal.timeout() corta la espera y deja
// que el catch de cada llamada haga su trabajo normal.
const PROVIDER_TIMEOUT_MS = 20_000;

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
  const res = await fetch(url, { signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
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
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini vision respondió ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p: { text?: string }) => p.text ?? "").join("");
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
  const chain: [string, typeof callGroqOrchestrator][] = [
    ["Groq", callGroqOrchestrator],
    ["Gemini", callGeminiOrchestrator],
    ["Mistral", callMistralOrchestrator],
    ["Nemotron", callNemotronOrchestrator],
  ];
  let lastError: unknown;
  for (const [name, fn] of chain) {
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
