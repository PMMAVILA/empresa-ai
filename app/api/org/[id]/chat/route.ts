import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { tools, getTool } from "@/lib/ai/tools";
import { READ_ROLES } from "@/lib/ai/tools/helpers";
import { toOpenAITool, type OpenAITool } from "@/lib/ai/tool-schema";
import {
  callGroq,
  callNemotron,
  callGemini,
  callOrchestrator,
  SinProveedoresConfigurados,
} from "@/lib/ai/providers";
import type { ChatMessage } from "@/lib/ai/provider";
import { checkUsageLimit, incrementUsage } from "@/lib/freemium/check";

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

// Herramientas de solo lectura que igual tienen que cortar el turno y
// esperar una respuesta real del usuario antes de seguir (aunque no
// tengan efecto en la base) — hoy solo preview_email.
const WAIT_FOR_USER_TOOLS = new Set(["preview_email"]);

// El primer paso de cada pedido usa tool_choice "required" (nunca
// puede "confirmar" algo sin ejecutar nada — el bug original de este
// proyecto). Pero eso deja al modelo sin salida cuando lo correcto es
// simplemente pedir un dato que falta (ej. el cuerpo de un correo) en
// vez de actuar — se vio trabado en vivo por esto mismo. Esta
// herramienta le da una forma segura de "preguntar" sin violar el
// requisito de llamar siempre a algo: nunca ejecuta una acción real,
// solo hace que el turno termine devolviendo la pregunta.
const ASK_USER_TOOL: OpenAITool = {
  type: "function",
  function: {
    name: "ask_user",
    description:
      "Usala cuando necesites pedirle al usuario un dato que falta para completar el pedido (ej. el cuerpo de un correo, cuál cliente entre varios) en vez de suponerlo o inventarlo.",
    parameters: {
      type: "object",
      properties: {
        question: {
          type: "string",
          description: "La pregunta, breve y en lenguaje natural, para hacerle al usuario.",
        },
      },
      required: ["question"],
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

export type TableData = { columns: string[]; rows: Record<string, unknown>[] };
export type Adjunto = { kind: "photo"; path: string; description?: string | null };
/** Qué respalda la respuesta: herramienta ejecutada y cuántas filas dio. */
export type Fuente = { tool: string; label: string; count?: number };
export type ChatResult = {
  reply: string;
  table?: TableData | null;
  adjuntos?: Adjunto[];
  fuentes?: Fuente[];
};

/** Acumulador que atraviesa el turno. Existe para no tener que tocar
 *  los trece puntos de retorno del orquestador: se llena a medida que
 *  se ejecutan herramientas y se vuelca una sola vez, en handleChat. */
type Recolector = { adjuntos: Adjunto[]; fuentes: Fuente[] };

/** Nombre legible de cada herramienta para mostrar como fuente. */
const ETIQUETA_FUENTE: Record<string, string> = {
  find_transactions: "movimientos",
  find_customers: "clientes",
  find_suppliers: "proveedores",
  find_products: "productos",
  find_tasks: "tareas",
  find_documents: "documentos",
  find_photos: "fotos",
  find_locations: "sedes",
  find_community_posts: "publicaciones de la comunidad",
  get_inventory_status: "inventario",
  check_alerts: "alertas",
  create_report: "reporte generado",
};

// El chat solo podía mostrar texto plano — cuando el usuario pedía
// "dame el detalle en un cuadro" no había forma real de hacerlo, y el
// modelo respondía vago porque no tenía dónde poner los datos. Esto
// arma una tabla real a partir del resultado CRUDO de una herramienta
// de lectura (no de lo que el LLM diga) — misma lógica que ya usamos
// para no confiar en el LLM con datos que deben ser exactos.
function toTableData(value: unknown): TableData | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (typeof value[0] !== "object" || value[0] === null) return null;
  const columns = Array.from(
    new Set(value.flatMap((row) => Object.keys(row as Record<string, unknown>)))
  );
  return { columns, rows: value as Record<string, unknown>[] };
}

// Red de seguridad general: a veces el modelo, confundido, devuelve
// texto que imita la forma de un tool-call (JSON crudo, "tool":,
// <TOOLCALL>..., <function(...)=...>...) en vez de lenguaje natural
// real o de un tool_calls estructurado. Se vieron en vivo varios
// formatos distintos de esta misma fuga — en vez de sumar un patrón
// por cada uno nuevo que aparezca, además de los formatos ya
// conocidos se busca la firma genérica de "esto es código, no una
// frase": un identificador tipo snake_case (como los nombres de
// nuestras herramientas: find_customers, send_email, etc.) seguido de
// un paréntesis. Nunca se le muestra nada de esto al cliente — se
// cambia por un mensaje genérico. Se aplica a TODA respuesta antes de
// devolverla, sin excepción.
function safeReply(text: string | undefined | null, fallback: string): string {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return fallback;
  const looksLikeRawToolCall =
    trimmed.startsWith("{") ||
    trimmed.startsWith("[") ||
    trimmed.includes("<TOOLCALL") ||
    /<\/?function\b/i.test(trimmed) ||
    /"(tool|name|function|arguments|tool_calls)"\s*:/.test(trimmed) ||
    /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\s*\(/.test(trimmed);
  if (looksLikeRawToolCall) {
    console.error("[chat] safeReply bloqueó esta respuesta:", trimmed);
  }
  return looksLikeRawToolCall ? fallback : trimmed;
}

// Extraído de handleChat (antes vivía inline) para poder reusarlo en
// Tier B de las pruebas automatizadas (Paso 26, tests/agent/) sin
// duplicar el prompt real que usa el chat en producción — mismo
// criterio de "un solo lugar de verdad" que el resto del proyecto.
export function buildOrchestratorSystem(orgName: string, preferencesNote: string): string {
  return `Sos el asistente de voz de "${orgName}", una plataforma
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
- Para mandar un correo (send_email), NUNCA saltes directo a send_email. Seguí
  este orden, en pasos separados:
  1) conseguí el destinatario real (buscalo con find_* si hace falta),
  2) si el asunto o el cuerpo no vinieron en el pedido del usuario, preguntaselos
     y esperá su respuesta antes de seguir (no los inventes),
  3) con destinatario, asunto y cuerpo ya definidos, llamá a preview_email y
     mostrale al usuario el resultado (incluye la firma automáticamente),
     preguntando si confirma el envío,
  4) recién cuando el usuario confirme explícitamente en un mensaje nuevo (ej.
     "sí", "dale", "enviá"), llamá a send_email con los mismos datos que ya
     mostraste en la vista previa.
- Si te falta un dato para completar cualquier acción y no lo tenés todavía
  (asunto, cuerpo, cuál cliente entre varios, etc.), usá ask_user para
  pedírselo — NUNCA lo inventes ni sigas adelante sin ese dato.
- Si te preguntan algo tipo "¿qué proveedor vende X?" o piden una recomendación
  (proveedor, producto, servicio), buscá en este orden, sin saltear pasos:
  1) find_suppliers/find_products (los datos propios de la organización),
  2) si no hay resultado, find_community_posts (recomendaciones/experiencias
     de otras empresas en la comunidad — nunca reveles de qué organización
     salió cada dato propio, solo lo que ya es público en la comunidad),
  3) si tampoco hay nada ahí, decilo con honestidad: la búsqueda en fuentes
     externas todavía no está disponible en esta plataforma — NUNCA digas que
     vas a buscar afuera si no vas a hacerlo de verdad.
- Si te piden compartir algo con la comunidad empresarial (una pregunta, una
  recomendación, una experiencia), usá create_community_post — nunca incluyas
  ahí datos privados de la organización (montos, nombres de clientes/
  proveedores reales, etc.) salvo que el usuario te lo haya pedido explícita y
  literalmente compartir.
- Para cualquier otra consulta (charla, preguntas generales o de negocio como
  "¿qué es el margen bruto?"), usá route_to_model eligiendo el modelo más adecuado.
Cuando ya hayas terminado todos los pasos necesarios, confirmá en pasado y de forma
breve, como si hablaras, sin llamar ninguna herramienta más.
Nunca menciones IDs, códigos internos ni identificadores técnicos de la base de
datos — el cliente no es técnico, hablale siempre en términos simples y cotidianos.${preferencesNote}`;
}

// Mismo criterio: catálogo de tools estático, no depende de nada por
// request — se exporta para que Tier B pueda armar el mismo pedido
// exacto que arma el chat real en producción.
export const ORG_TOOLS: OpenAITool[] = [...tools.map(toOpenAITool), ROUTE_TO_MODEL_TOOL, ASK_USER_TOOL];

// Paso 22 (memoria): la lógica del turno queda igual que siempre —
// solo cambia CÓMO devuelve el resultado (objeto plano en vez de
// Response.json envuelto en cada punto), para que POST pueda
// persistir el mensaje + la respuesta en chat_messages en un único
// lugar, después de decidir la respuesta final, sin duplicar ninguna
// de las guardas de abajo.
// Exportada para reuso desde app/api/telegram/webhook/route.ts (Paso
// 25) — mismo agente, mismo catálogo de herramientas, solo cambia el
// canal de entrada.
export async function handleChat(
  supabase: SupabaseClient,
  orgId: string,
  userId: string,
  message: string,
  cleanHistory: ChatMessage[],
  orgName: string,
  preferencesNote: string
): Promise<ChatResult> {
  const recolector: Recolector = { adjuntos: [], fuentes: [] };
  const resultado = await ejecutarTurno(
    supabase, orgId, userId, message, cleanHistory, orgName, preferencesNote, recolector
  );
  return {
    ...resultado,
    ...(recolector.adjuntos.length ? { adjuntos: recolector.adjuntos } : {}),
    ...(recolector.fuentes.length ? { fuentes: recolector.fuentes } : {}),
  };
}

async function ejecutarTurno(
  supabase: SupabaseClient,
  orgId: string,
  userId: string,
  message: string,
  cleanHistory: ChatMessage[],
  orgName: string,
  preferencesNote: string,
  recolector: Recolector
): Promise<ChatResult> {
  const messages: ChatMessage[] = [...cleanHistory, { role: "user", content: message }];

  const ORCHESTRATOR_SYSTEM = buildOrchestratorSystem(orgName, preferencesNote);
  const orgTools = ORG_TOOLS;

  // Máximo de pasos reales encadenados (ej. buscar cliente -> mandarle
  // el correo con el dato encontrado) antes de cortar por las dudas.
  // Un poco más alto que antes porque ahora un pedido puede necesitar
  // un paso extra de auto-corrección (ver guardas más abajo).
  const MAX_STEPS = 6;

  // Mismo tool+args que ya se ejecutó en este pedido — evita el bug
  // real que se vio en vivo: el modelo repitiendo la misma búsqueda
  // (find_customers) cuatro veces seguidas sin nunca responder.
  const calledSignatures = new Set<string>();

  // Emails que salieron de una búsqueda real (find_customers/
  // find_suppliers) en este mismo pedido — para bloquear el otro bug
  // real que se vio en vivo: el modelo saltando la búsqueda y
  // llamando a preview_email/send_email con una dirección inventada
  // (ej. "piero@example.com").
  const knownRealEmails = new Set<string>();

  // Última tabla real vista en este pedido (resultado crudo de una
  // herramienta de lectura) — se adjunta a la respuesta final si el
  // último paso fue justamente mostrar esos datos.
  let lastTable: TableData | null = null;

  try {
    let convo: ChatMessage[] = messages;

    for (let step = 0; step < MAX_STEPS; step++) {
      // El primer paso siempre tiene que intentar una acción real
      // ("required"). De ahí en más, el modelo puede seguir
      // encadenando otra herramienta con datos reales del paso
      // anterior, o cerrar con una respuesta en texto plano ("auto").
      const toolChoice = step === 0 ? "required" : "auto";
      let decision = await callOrchestrator(ORCHESTRATOR_SYSTEM, convo, orgTools, toolChoice);
      let call = decision?.tool_calls?.[0];

      if (!call && step === 0) {
        // No debería pasar con tool_choice "required" — pero algún
        // proveedor de la cadena, bajo carga (ej. rate limit
        // momentáneo), a veces igual devuelve texto plano en vez de
        // una llamada estructurada. Antes de darnos por vencidos,
        // reintentamos una vez más entero (recorre toda la cadena de
        // proveedores de nuevo) — nunca bajamos a "auto" acá, eso
        // reabriría el bug original (confirmar sin ejecutar).
        console.error(
          "El orquestador no llamó ninguna herramienta pese a tool_choice=required, reintentando una vez.",
          decision
        );
        decision = await callOrchestrator(ORCHESTRATOR_SYSTEM, convo, orgTools, toolChoice);
        call = decision?.tool_calls?.[0];
      }

      if (!call) {
        if (step === 0) {
          console.error(
            "El orquestador no llamó ninguna herramienta ni tras reintentar.",
            decision
          );
          return {
            reply: "No pude procesar ese pedido, probá de nuevo.",
          };
        }
        // En un paso posterior, "sin tool call" significa que el
        // modelo ya terminó la cadena y esto es su respuesta final.
        return {
          reply: safeReply(decision?.content, "Listo, hecho."),
          ...(lastTable ? { table: lastTable } : {}),
        };
      }

      const args = JSON.parse(call.function.arguments || "{}");
      console.log(`[chat] paso ${step}: ${call.function.name}(${JSON.stringify(args)})`);

      if (call.function.name === "ask_user") {
        // Nunca ejecuta nada real — es la salida segura para "necesito
        // un dato que falta" bajo tool_choice "required". Termina el
        // turno acá siempre, tal como preview_email.
        return {
          reply: safeReply(args.question, "¿Podés darme más detalles sobre ese pedido?"),
        };
      }

      const signature = `${call.function.name}:${JSON.stringify(args)}`;
      if (calledSignatures.has(signature)) {
        // Ya se ejecutó exactamente esta misma llamada en este
        // pedido — repetirla no cambia nada. Se corta acá con una
        // última vuelta de solo texto, en vez de dejar que el modelo
        // se quede dando vueltas hasta agotar los pasos permitidos.
        console.error(`Llamada repetida (${signature}), se corta el encadenado.`);
        const followUp = await callOrchestrator(
          ORCHESTRATOR_SYSTEM,
          [
            ...convo,
            {
              role: "user",
              content:
                "(Ya ejecutaste exactamente eso mismo antes en esta conversación — repetirlo no va a cambiar el resultado. Respondé ahora con lo que ya sabés, en una frase breve, sin llamar ninguna herramienta más.)",
            },
          ],
          orgTools,
          "none"
        );
        return {
          reply: safeReply(followUp?.content, "No pude terminar de procesar ese pedido, probá reformularlo."),
        };
      }
      calledSignatures.add(signature);

      if (
        (call.function.name === "preview_email" || call.function.name === "send_email") &&
        typeof args.to === "string"
      ) {
        const to = args.to.toLowerCase();
        const typedByUser = message.toLowerCase().includes(to);
        if (!knownRealEmails.has(to) && !typedByUser) {
          // El destinatario no salió de ninguna búsqueda real en este
          // pedido, ni el usuario lo escribió él mismo — nunca se
          // ejecuta la herramienta con un dato que puede ser
          // inventado. Se vio pasar en vivo: el modelo saltó la
          // búsqueda y mandó a "piero@example.com" en vez del email
          // real del cliente.
          console.error(`Destinatario no verificado en este pedido: ${to}`);
          convo = [
            ...convo,
            {
              role: "user",
              content: `(No puedo confirmar que "${to}" sea un destinatario real — no salió de ninguna búsqueda en este pedido ni lo escribiste vos. Buscá primero con la herramienta find_* correspondiente antes de intentar de nuevo.)`,
            },
          ];
          continue;
        }
      }

      if (call.function.name === "route_to_model") {
        const target = args.model as "groq" | "nemotron" | "gemini";
        const reply =
          target === "groq"
            ? await callGroq(DOWNSTREAM_SYSTEM, convo)
            : target === "nemotron"
            ? await callNemotron(DOWNSTREAM_SYSTEM, convo)
            : await callGemini(DOWNSTREAM_SYSTEM, convo);
        return {
          reply: safeReply(reply, "No pude responder eso, probá reformularlo."),
        };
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
        return {
          reply: "No entendí bien ese pedido, ¿podés decirlo de otra forma?",
        };
      }

      const result = await tool.execute(args, {
        supabase,
        organizationId: orgId,
        userId,
      });

      if (result.success) {
        // Fuentes: qué se consultó para poder responder. Sólo las que
        // aportan datos — crear o corregir algo no es "una fuente".
        const etiqueta = ETIQUETA_FUENTE[call.function.name];
        if (etiqueta) {
          recolector.fuentes.push({
            tool: call.function.name,
            label: etiqueta,
            count: Array.isArray(result.data) ? result.data.length : undefined,
          });
        }

        // Imágenes: se guarda la RUTA, nunca una URL firmada (expiran
        // a los 300s y el historial quedaría con imágenes rotas).
        if (call.function.name === "find_photos" && Array.isArray(result.data)) {
          for (const foto of result.data as { file_path?: string; description?: string }[]) {
            if (foto.file_path) {
              recolector.adjuntos.push({
                kind: "photo",
                path: foto.file_path,
                description: foto.description ?? null,
              });
            }
          }
        }
      }

      if (
        result.success &&
        (call.function.name === "find_customers" || call.function.name === "find_suppliers") &&
        Array.isArray(result.data)
      ) {
        for (const row of result.data as { email?: string }[]) {
          if (row.email) knownRealEmails.add(row.email.toLowerCase());
        }
      }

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
        return {
          reply: `No pude completar esa acción: ${
            result.error ?? "ocurrió un error inesperado"
          }`,
        };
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
        return {
          reply: `Encontré varios resultados: ${options}. ¿A cuál te referís?`,
          table: toTableData(sanitizedResult.data),
        };
      }

      if (tool.requiredRoles !== READ_ROLES || WAIT_FOR_USER_TOOLS.has(call.function.name)) {
        // La herramienta que se acaba de ejecutar o bien tiene efecto
        // real (mandar un correo, crear un registro, etc.), o bien es
        // un punto donde SIEMPRE hay que esperar la confirmación del
        // usuario antes de seguir (preview_email) — en ambos casos el
        // turno se cierra acá. Nunca se le da al modelo la chance de
        // "seguir encadenando" solo: así fue como en una prueba real
        // terminó mandando el mismo correo 3 veces seguidas antes de
        // darse por terminado. Una sola vuelta más, con tool_choice
        // "none" (no puede ejecutar nada), solo para redactar la
        // respuesta — el próximo tool call recién puede pasar en un
        // pedido nuevo, genuinamente después de que el usuario responda.
        const isPreview = call.function.name === "preview_email";
        const followUp = await callOrchestrator(
          ORCHESTRATOR_SYSTEM,
          [
            ...convo,
            {
              role: "user",
              content: isPreview
                ? `(Armaste esta vista previa del correo, todavía SIN enviar: ${JSON.stringify(
                    sanitizedResult
                  )}. Mostrale al usuario el destinatario, asunto y cuerpo tal cual quedaron, y preguntale si confirma el envío.)`
                : `(Ejecutaste ${call.function.name} y este fue el resultado real: ${JSON.stringify(
                    sanitizedResult
                  )}. Confirmá el resultado en una frase breve, en pasado, sin tecnicismos.)`,
            },
          ],
          orgTools,
          "none"
        );
        return {
          reply: safeReply(followUp?.content, "Listo, hecho."),
        };
      }

      // Fue una búsqueda/consulta de solo lectura, sin efecto real —
      // es seguro encadenar otro paso. Se guarda la tabla real (no lo
      // que el LLM diga) por si el turno termina describiendo
      // justamente este resultado.
      lastTable = toTableData(sanitizedResult.data) ?? lastTable;

      // No se reinyecta el JSON crudo de "decision" (con el tool_call)
      // como si fuera un mensaje de chat real — un modelo chico se
      // puede confundir y repetirlo tal cual. Se describe en una sola
      // línea de texto plano, con el resultado REAL, qué pasó.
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
    return {
      reply:
        "Hice varios pasos con ese pedido pero no llegué a confirmarlo del todo — revisalo, por las dudas.",
    };
  } catch (err) {
    // Si el orquestador (el único que decide QUÉ acción tomar) falla
    // — rate limit, timeout, lo que sea — antes se respondía con Groq
    // directo como fallback conversacional. Groq no tiene herramientas
    // ni sabe si la acción pedida se ejecutó o no, así que ante un
    // pedido de acción ("mandale un correo a...") terminaba
    // "confirmando" algo que jamás pasó, solo por sonar servicial. Es
    // el mismo bug de confianza por otra puerta — se corta acá con un
    // mensaje fijo y honesto, sin ningún LLM de por medio.
    // Falta configuración: reintentar no sirve, hay que cargar una clave.
    if (err instanceof SinProveedoresConfigurados) {
      console.error("Sin proveedores de IA configurados: revisá .env.local");
      return {
        reply:
          "Todavía no hay ningún proveedor de IA configurado, así que no puedo " +
          "responder. Hace falta cargar al menos una clave (GROQ_API_KEY, " +
          "GEMINI_API_KEY, MISTRAL_API_KEY o NVIDIA_API_KEY) en .env.local y " +
          "reiniciar el servidor.",
      };
    }
    console.error("Error en /api/org/[id]/chat, orquestador no disponible:", err);
    return {
      reply:
        "El asistente no está disponible en este momento, probá de nuevo en unos minutos.",
    };
  }
}

export async function POST(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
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

  // Paso 23 (Freemium): chequeo ANTES de gastar la llamada real al
  // proveedor de IA — si no hay cupo, ni siquiera se arma el pedido al
  // orquestador. Mensaje claro en español, no un error técnico.
  const usage = await checkUsageLimit(supabase, params.id, "ai_message");
  if (!usage.allowed) {
    return Response.json({ reply: usage.reason });
  }

  const { message } = await req.json();

  // Paso 22 (memoria conversacional): el historial ya no lo manda el
  // cliente — se carga acá, de la base, que ahora es la fuente real
  // (antes se perdía al recargar la página). Últimos 20 mensajes
  // alcanzan de sobra para dar contexto sin inflar el prompt.
  const { data: recentMessages } = await supabase
    .from("chat_messages")
    .select("role, content")
    .eq("organization_id", params.id)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  const cleanHistory: ChatMessage[] = (recentMessages ?? [])
    .slice()
    .reverse()
    .map((m) => ({ role: m.role as ChatMessage["role"], content: m.content }));

  // Paso 22 (memoria de preferencias): si el usuario ya guardó una
  // preferencia, se le suma al system prompt para que influya de
  // verdad en el comportamiento del agente, no quede guardada sin uso.
  const { data: prefs } = await supabase
    .from("user_preferences")
    .select("default_report_period, alert_expense_threshold")
    .eq("user_id", userId)
    .eq("organization_id", params.id)
    .maybeSingle();

  let preferencesNote = "";
  if (prefs?.default_report_period) {
    preferencesNote += `\nPreferencia del usuario: cuando pida un reporte sin especificar el período, usá "${prefs.default_report_period}" como período por defecto.`;
  }
  if (prefs?.alert_expense_threshold) {
    preferencesNote += `\nPreferencia del usuario: le interesan especialmente los gastos mayores a S/ ${prefs.alert_expense_threshold}.`;
  }

  const result = await handleChat(
    supabase,
    params.id,
    userId,
    message,
    cleanHistory,
    org.name,
    preferencesNote
  );

  // Paso 23 (Freemium): se cuenta después de una respuesta real del
  // orquestador (no se cuenta el rechazo de arriba por falta de cupo).
  // Best-effort, mismo criterio que el resto de la app.
  await incrementUsage(supabase, params.id, "ai_message");

  // Best-effort: si falla el guardado, no rompe la respuesta al
  // usuario — mismo criterio que embeddings (Paso 16).
  try {
    await supabase.from("chat_messages").insert([
      { organization_id: params.id, user_id: userId, role: "user", content: message },
      {
        organization_id: params.id,
        user_id: userId,
        role: "assistant",
        content: result.reply,
        table_data: result.table ?? null,
        attachments: result.adjuntos ?? null,
        sources: result.fuentes ?? null,
      },
    ]);
  } catch (err) {
    console.error("[chat] no se pudo guardar el historial (best-effort):", err);
  }

  return Response.json(result);
}
