import { createClient } from "@/lib/supabase/server";
import { tools, getTool } from "@/lib/ai/tools";
import { READ_ROLES } from "@/lib/ai/tools/helpers";
import { toOpenAITool, type OpenAITool } from "@/lib/ai/tool-schema";
import {
  callGroq,
  callNemotron,
  callGemini,
  callOrchestrator,
} from "@/lib/ai/providers";
import type { ChatMessage } from "@/lib/ai/provider";

const ROUTE_TO_MODEL_TOOL: OpenAITool = {
  type: "function",
  function: {
    name: "route_to_model",
    description:
      "Delega la respuesta al modelo especializado más adecuado para consultas que no son una acción de negocio.",
    parameters: {
      type: "object",
      properties: {
        model: {
          type: "string",
          enum: ["groq", "nemotron", "gemini"],
          description:
            "groq: charla rápida y cotidiana. nemotron: razonamiento técnico o cálculos complejos. gemini: conocimiento general o preguntas de negocio (ej. \"¿qué es el margen bruto?\").",
        },
      },
      required: ["model"],
    },
  },
};

const DOWNSTREAM_SYSTEM = `Sos el asistente de voz de una plataforma empresarial.
Respondés siempre en español, de forma breve y directa, como si hablaras en voz alta.
Nunca uses formato Markdown (nada de **negrita**, #, listas con guiones, bloques
de código ni notación LaTeX) porque tu respuesta se lee en voz alta tal cual —
escribí todo en texto plano.`;

// Campos internos (id, auditoría) que no le sirven para nada a un
// cliente no técnico — se filtran antes de mandarle el resultado de
// una herramienta al modelo, para que nunca los "lea en voz alta".
const INTERNAL_FIELDS = new Set([
  "id",
  "organization_id",
  "created_by",
  "updated_by",
  "created_at",
  "updated_at",
]);

function sanitizeForConfirmation(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeForConfirmation);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !INTERNAL_FIELDS.has(key))
        .map(([key, val]) => [key, sanitizeForConfirmation(val)])
    );
  }
  return value;
}

// Red de seguridad general: a veces el modelo, confundido, devuelve
// texto que imita la forma de un tool-call (JSON crudo, "tool":,
// <TOOLCALL>...) en vez de lenguaje natural real o de un tool_calls
// estructurado. Nunca se le muestra eso al cliente — se cambia por un
// mensaje genérico. Se aplica a TODA respuesta antes de devolverla,
// sin excepción.
function safeReply(text: string | undefined | null, fallback: string): string {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return fallback;
  const looksLikeRawToolCall =
    trimmed.startsWith("{") ||
    trimmed.startsWith("[") ||
    trimmed.includes("<TOOLCALL") ||
    /"(tool|name|function|arguments|tool_calls)"\s*:/.test(trimmed);
  return looksLikeRawToolCall ? fallback : trimmed;
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;

  if (!userId) {
    return Response.json({ error: "No autenticado" }, { status: 401 });
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", params.id)
    .single();

  if (!org) {
    return Response.json(
      { error: "Organización no encontrada o sin acceso" },
      { status: 404 }
    );
  }

  const { message, history = [] } = await req.json();
  const messages: ChatMessage[] = [...history, { role: "user", content: message }];

  const ORCHESTRATOR_SYSTEM = `Sos el asistente de voz de "${org.name}", una plataforma
empresarial.
- Si el pedido es una acción de negocio (clientes, proveedores, productos, ingresos,
  egresos, inventario) o de correo/calendario, llamá la herramienta correspondiente.
- Si te falta un dato real para completar la acción (por ejemplo, el email de un
  cliente para mandarle un correo), primero buscalo con la herramienta find_* —
  NUNCA inventes ni supongas un dato como un email, teléfono o ID.
  Podés necesitar más de un paso: buscar primero, y una vez que tengas el dato real
  del resultado de esa búsqueda, recién ahí ejecutar la acción final con ese dato.
- Si el pedido dice "buscar", "encontrar" o menciona a alguien que probablemente ya
  existe (clientes, proveedores, productos), usá SIEMPRE la herramienta find_*
  correspondiente. Usá create_* únicamente cuando el pedido diga explícitamente
  "crear", "agregar" o "nuevo" — nunca como reemplazo de una búsqueda, porque
  duplicaría un registro que ya existe.
- Para cualquier otra consulta (charla, preguntas generales o de negocio como
  "¿qué es el margen bruto?"), usá route_to_model eligiendo el modelo más adecuado.
Cuando ya hayas terminado todos los pasos necesarios, confirmá en pasado y de forma
breve, como si hablaras, sin llamar ninguna herramienta más.
Nunca menciones IDs, códigos internos ni identificadores técnicos de la base de
datos — el cliente no es técnico, hablale siempre en términos simples y cotidianos.`;

  const orgTools = [...tools.map(toOpenAITool), ROUTE_TO_MODEL_TOOL];

  // Máximo de pasos reales encadenados (ej. buscar cliente -> mandarle
  // el correo con el dato encontrado) antes de cortar por las dudas.
  const MAX_STEPS = 4;

  try {
    let convo: ChatMessage[] = messages;

    for (let step = 0; step < MAX_STEPS; step++) {
      // El primer paso siempre tiene que intentar una acción real
      // ("required"). De ahí en más, el modelo puede seguir
      // encadenando otra herramienta con datos reales del paso
      // anterior, o cerrar con una respuesta en texto plano ("auto").
      const toolChoice = step === 0 ? "required" : "auto";
      const decision = await callOrchestrator(ORCHESTRATOR_SYSTEM, convo, orgTools, toolChoice);
      const call = decision?.tool_calls?.[0];

      if (!call) {
        if (step === 0) {
          // No debería pasar con tool_choice "required" en el primer
          // paso. Si igual devuelve texto plano acá, no se lo mostramos
          // como si fuera una confirmación real — sería el mismo bug
          // de confianza otra vez.
          console.error(
            "El orquestador no llamó ninguna herramienta pese a tool_choice=required."
          );
          return Response.json({
            reply: "No pude procesar ese pedido, probá de nuevo.",
          });
        }
        // En un paso posterior, "sin tool call" significa que el
        // modelo ya terminó la cadena y esto es su respuesta final.
        return Response.json({
          reply: safeReply(decision?.content, "Listo, hecho."),
        });
      }

      const args = JSON.parse(call.function.arguments || "{}");
      console.log(`[chat] paso ${step}: ${call.function.name}(${JSON.stringify(args)})`);

      if (call.function.name === "route_to_model") {
        const target = args.model as "groq" | "nemotron" | "gemini";
        const reply =
          target === "groq"
            ? await callGroq(DOWNSTREAM_SYSTEM, convo)
            : target === "nemotron"
            ? await callNemotron(DOWNSTREAM_SYSTEM, convo)
            : await callGemini(DOWNSTREAM_SYSTEM, convo);
        return Response.json({
          reply: safeReply(reply, "No pude responder eso, probá reformularlo."),
        });
      }

      const tool = getTool(call.function.name);

      if (!tool) {
        // El modelo inventó un nombre de herramienta que no existe en
        // nuestro catálogo. No tiene sentido pedirle a un modelo (a
        // veces confundido) que arme una confirmación en base a su
        // propio error — se corta acá con un mensaje fijo y seguro, sin
        // otra vuelta de LLM de por medio.
        console.error(
          `El orquestador llamó una herramienta inexistente: ${call.function.name}`
        );
        return Response.json({
          reply: "No entendí bien ese pedido, ¿podés decirlo de otra forma?",
        });
      }

      const result = await tool.execute(args, {
        supabase,
        organizationId: params.id,
        userId,
      });

      const sanitizedResult = {
        success: result.success,
        data: sanitizeForConfirmation(result.data),
        error: result.error,
      };

      if (!result.success) {
        // Nunca se le pide al modelo que "confirme" un resultado que
        // falló — ahí es exactamente donde nació el bug de confianza
        // (el agente dijo "listo, enviado" sobre un envío que nunca
        // pasó). Si tool.execute() dice que falló, la respuesta sale
        // directo de acá, en código, sin pasar de nuevo por el LLM.
        console.error(
          `${call.function.name} falló: ${result.error ?? "sin detalle"}`
        );
        return Response.json({
          reply: `No pude completar esa acción: ${
            result.error ?? "ocurrió un error inesperado"
          }`,
        });
      }

      if (
        call.function.name.startsWith("find_") &&
        Array.isArray(result.data) &&
        result.data.length > 1
      ) {
        // Varios resultados posibles (ej. dos clientes con nombres
        // parecidos) — nunca dejamos que el modelo elija uno "a ojo"
        // y siga de largo con una acción real (mandar un correo,
        // etc.). Se corta acá y se le devuelve la lista al usuario
        // para que aclare, en vez de arriesgarse a actuar sobre el
        // destinatario equivocado.
        const options = (result.data as { name?: string }[])
          .map((r) => r.name)
          .filter(Boolean)
          .join(", ");
        return Response.json({
          reply: `Encontré varios resultados: ${options}. ¿A cuál te referís?`,
        });
      }

      if (tool.requiredRoles !== READ_ROLES) {
        // La herramienta que se acaba de ejecutar tiene efecto real
        // (mandar un correo, crear un registro, etc.) — una vez que
        // tuvo éxito, el turno se cierra acá. Nunca se le da al modelo
        // la chance de "seguir encadenando" y volver a llamarla de
        // nuevo: así fue como en una prueba real terminó mandando el
        // mismo correo 3 veces seguidas antes de darse por terminado.
        // Una sola vuelta más, con tool_choice "none" (no puede
        // ejecutar nada), solo para redactar la confirmación.
        const followUp = await callOrchestrator(
          ORCHESTRATOR_SYSTEM,
          [
            ...convo,
            {
              role: "user",
              content: `(Ejecutaste ${call.function.name} y este fue el resultado real: ${JSON.stringify(
                sanitizedResult
              )}. Confirmá el resultado en una frase breve, en pasado, sin tecnicismos.)`,
            },
          ],
          orgTools,
          "none"
        );
        return Response.json({
          reply: safeReply(followUp?.content, "Listo, hecho."),
        });
      }

      // Fue una búsqueda/consulta de solo lectura, sin efecto real —
      // es seguro encadenar otro paso. No se reinyecta el JSON crudo
      // de "decision" (con el tool_call) como si fuera un mensaje de
      // chat real — un modelo chico se puede confundir y repetirlo
      // tal cual. Se describe en una sola línea de texto plano, con
      // el resultado REAL, qué pasó.
      convo = [
        ...convo,
        {
          role: "user",
          content: `(Ejecutaste ${call.function.name} y este fue el resultado real: ${JSON.stringify(
            sanitizedResult
          )}. Si necesitás otro paso para terminar el pedido original usando ESTOS datos reales, llamá la herramienta correspondiente. Si ya está todo hecho, confirmá en una frase breve, en pasado, sin tecnicismos y sin agregar datos que no estén en este resultado.)`,
        },
      ];
    }

    // Se llegó al límite de pasos sin una respuesta final en texto
    // plano — mejor no inventar una confirmación de que "todo salió
    // bien" cuando no estamos seguros de en qué quedó.
    return Response.json({
      reply:
        "Hice varios pasos con ese pedido pero no llegué a confirmarlo del todo — revisalo, por las dudas.",
    });
  } catch (err) {
    // Si el orquestador (el único que decide QUÉ acción tomar) falla
    // — rate limit, timeout, lo que sea — antes se respondía con Groq
    // directo como fallback conversacional. Groq no tiene herramientas
    // ni sabe si la acción pedida se ejecutó o no, así que ante un
    // pedido de acción ("mandale un correo a...") terminaba
    // "confirmando" algo que jamás pasó, solo por sonar servicial. Es
    // el mismo bug de confianza por otra puerta — se corta acá con un
    // mensaje fijo y honesto, sin ningún LLM de por medio.
    console.error("Error en /api/org/[id]/chat, orquestador no disponible:", err);
    return Response.json({
      reply:
        "El asistente no está disponible en este momento, probá de nuevo en unos minutos.",
    });
  }
}
