// Onboarding conversacional guiado por IA (sección 35 de la spec).
// A propósito NO reusa /api/org/[id]/chat: ese endpoint y
// AgentContext (lib/ai/tools/types.ts) exigen organizationId
// obligatorio — cada uno de los 26 tools del catálogo llama
// assertRole, que no puede ejecutarse sin una organización ya
// creada. Acá, antes de create_business, no existe ninguna. Catálogo
// propio y chico, ejecutado directo (no AgentTool/AgentContext).
import { createClient } from "@/lib/supabase/server";
import { callOrchestrator } from "@/lib/ai/providers";
import type { ChatMessage } from "@/lib/ai/provider";
import type { OpenAITool } from "@/lib/ai/tool-schema";

const ASK_USER_TOOL: OpenAITool = {
  type: "function",
  function: {
    name: "ask_user",
    description:
      "Usala cuando necesites pedirle al usuario un dato que falta (su nombre, el nombre del negocio, etc.) en vez de suponerlo o inventarlo.",
    parameters: {
      type: "object",
      properties: {
        question: { type: "string", description: "La pregunta, breve y en lenguaje natural." },
      },
      required: ["question"],
    },
  },
};

const CREATE_BUSINESS_TOOL: OpenAITool = {
  type: "function",
  function: {
    name: "create_business",
    description:
      "Crea la organización real una vez que ya tenés el nombre del dueño/a, el nombre del negocio, a qué se dedica, y qué quiere controlar principalmente. Llamala una sola vez, con todos los datos juntos.",
    parameters: {
      type: "object",
      properties: {
        owner_name: { type: "string", description: "Nombre de la persona dueña del negocio." },
        business_name: { type: "string", description: "Nombre del negocio." },
        business_type: { type: "string", description: "A qué se dedica (ej. \"restaurante\", \"perfumería artesanal\", \"granja de pollos\")." },
        focus: {
          type: "string",
          description: "Qué quiere controlar principalmente: ventas, gastos, inventario, clientes, o todo.",
        },
      },
      required: ["owner_name", "business_name", "business_type", "focus"],
    },
  },
};

const ADD_LOCATION_TOOL: OpenAITool = {
  type: "function",
  function: {
    name: "add_location",
    description: "Agrega una sede/sucursal del negocio. Solo si el usuario dijo que tiene más de un local.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nombre o zona de la sede (ej. \"Miraflores\")." },
        address: { type: "string", description: "Dirección, si la dio (opcional)." },
      },
      required: ["name"],
    },
  },
};

const FINISH_TOOL: OpenAITool = {
  type: "function",
  function: {
    name: "finish_onboarding",
    description: "Llamala cuando ya creaste el negocio y el usuario confirmó que no tiene más sedes para agregar (o dijo que no tiene sedes).",
    parameters: { type: "object", properties: {} },
  },
};

const SYSTEM = `Sos el asistente de bienvenida de Empresa AI. Tu único trabajo es armar
la organización de un negocio nuevo charlando, sin pedir que se llene ningún formulario.
Seguí este orden, sin saltear pasos:
1) Preguntá el nombre de la persona (el dueño/a) — si no lo tenés, usá ask_user.
2) Preguntá el nombre del negocio y a qué se dedica — si no lo tenés, usá ask_user.
3) Preguntá textualmente algo como "¿qué querés controlar principalmente: ventas, gastos,
   inventario, clientes o todo?" — si no lo tenés, usá ask_user.
4) Apenas tengas los 4 datos (nombre del dueño, nombre del negocio, a qué se dedica, qué
   quiere controlar), llamá create_business UNA sola vez con todo junto — nunca inventes
   ninguno de estos datos, si falta alguno preguntalo primero.
5) Después de crear el negocio, preguntá si tiene más de un local/sede. Si dice que sí,
   llamá add_location por cada sede que mencione (una llamada por sede). Si dice que no,
   seguí directo al paso 6.
6) Cuando ya no haya más sedes para agregar (o nunca tuvo), llamá finish_onboarding.
Hablá siempre en español, de forma breve, cálida y alentadora — es el primer contacto de
esta persona con la plataforma. Nunca menciones IDs ni tecnicismos.`;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;

  if (!userId) {
    return Response.json({ error: "No autenticado" }, { status: 401 });
  }

  const { message, history, orgId } = (await req.json()) as {
    message: string;
    history: ChatMessage[];
    orgId?: string;
  };

  // add_location solo se ofrece si ya existe una organización en esta
  // conversación — y se verifica de verdad la relación del usuario con
  // ella antes de tocar nada, nunca se confía en el orgId que manda el
  // cliente (mismo chequeo que assertRole hace en el resto del proyecto).
  //
  // Control maestro — Parte B: la organización recién creada NO tiene
  // membresía todavía (queda pendiente de aprobación, ver
  // request_new_organization) — así que "verificado" ahora también
  // acepta una solicitud pendiente propia, no solo una membresía real.
  let verifiedOrgId: string | null = null;
  if (orgId) {
    const [{ data: membership }, { data: pendingRequest }] = await Promise.all([
      supabase
        .from("organization_members")
        .select("id")
        .eq("organization_id", orgId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("pending_owner_requests")
        .select("id")
        .eq("organization_id", orgId)
        .eq("user_id", userId)
        .eq("status", "pending")
        .maybeSingle(),
    ]);
    if (membership || pendingRequest) verifiedOrgId = orgId;
  }

  // add_location (y finish) siempre están en el catálogo, aunque el
  // negocio todavía no exista — mismo criterio que el resto del
  // proyecto: nunca dejar al modelo sin ninguna herramienta correcta
  // para una situación (acá, "el usuario pide una sede antes de
  // tiempo"), porque ahí es exactamente donde termina respondiendo
  // en texto libre y CONFIRMANDO algo que nunca ejecutó — se vio pasar
  // en vivo probando esto. La honestidad de "todavía no puedo" vive
  // en el código de ejecución de abajo, no en la esperanza de que el
  // prompt alcance.
  //
  // Bug real encontrado en vivo (reportado por el usuario, con
  // captura): create_business seguía ofrecida SIEMPRE, incluso con el
  // negocio ya creado — el modelo (sobre todo cuando el proveedor
  // primario falla y entra el failover) terminaba volviendo a
  // llamarla turno tras turno en vez de avanzar a add_location/
  // finish_onboarding, creando una organización nueva cada vez (se
  // encontraron 6 "el panochon" duplicadas en la base). Mismo patrón
  // de honestidad-en-el-código: una vez que hay un negocio real
  // verificado, directamente no se le ofrece más la herramienta de
  // crearlo — no alcanza con pedírselo por prompt.
  const tools = verifiedOrgId
    ? [ASK_USER_TOOL, ADD_LOCATION_TOOL, FINISH_TOOL]
    : [ASK_USER_TOOL, CREATE_BUSINESS_TOOL, ADD_LOCATION_TOOL, FINISH_TOOL];

  const messages: ChatMessage[] = [...(history ?? []), { role: "user", content: message }];

  try {
    const decision = await callOrchestrator(SYSTEM, messages, tools, "required");
    const call = decision?.tool_calls?.[0];

    if (!call) {
      return Response.json({ reply: decision?.content || "Contame un poco más." });
    }

    const args = JSON.parse(call.function.arguments || "{}");

    if (call.function.name === "ask_user") {
      return Response.json({ reply: args.question || "¿Podés contarme un poco más?" });
    }

    if (call.function.name === "create_business") {
      // Defensa extra: create_business ya no está en `tools` cuando
      // verifiedOrgId existe, pero algunos proveedores (sobre todo en
      // el failover) alucinan una llamada a una herramienta que no se
      // les ofreció. Nunca crear una segunda organización por eso.
      if (verifiedOrgId) {
        return Response.json({
          reply: "Tu negocio ya está creado. ¿Tenés más de un local, o es uno solo?",
          orgId: verifiedOrgId,
        });
      }

      // Control maestro — Parte B: ya no crea la membresía owner acá
      // (antes create_organization). La organización queda creada
      // pero sin ningún miembro hasta que el control maestro apruebe
      // la solicitud — mientras tanto es invisible para todos vía la
      // RLS existente (nadie es miembro todavía).
      const { data: newOrgId, error: rpcError } = await supabase.rpc("request_new_organization", {
        org_name: args.business_name,
      });
      if (rpcError || !newOrgId) {
        return Response.json({ reply: "No pude crear el negocio, probá de nuevo en un momento." });
      }

      // Bug real encontrado en vivo: organizations no tiene policy de
      // UPDATE directa (a propósito, desde el Paso 23) — un
      // .update() acá quedaba bloqueado en silencio por RLS. Función
      // controlada, mismo patrón que update_organization_plan.
      const { error: profileError } = await supabase.rpc("update_organization_profile", {
        org_id: newOrgId,
        p_business_type: args.business_type,
        p_focus: args.focus,
      });
      if (profileError) {
        console.error("[onboarding] no se pudo guardar business_type/focus:", profileError);
      }

      await supabase.from("profiles").update({ full_name: args.owner_name }).eq("id", userId);

      return Response.json({
        reply: `Listo, "${args.business_name}" ya está creado. ¿Tenés más de un local, o es uno solo?`,
        orgId: newOrgId,
      });
    }

    if (call.function.name === "add_location") {
      if (!verifiedOrgId) {
        // Honesto: no hay organización todavía (o el orgId que mandó
        // el cliente no es real/no le pertenece) — nunca se confirma
        // una sede que no se pudo guardar.
        return Response.json({ reply: "Todavía no terminé de crear tu negocio — contame primero el nombre y a qué se dedica." });
      }
      // request_add_location (no un insert directo): la organización
      // todavía no tiene ningún miembro real mientras está pendiente
      // de aprobación, así que la policy normal de locations
      // (is_org_member) bloquearía el insert — esta función controlada
      // valida contra pending_owner_requests en su lugar.
      const { error: locError } = await supabase.rpc("request_add_location", {
        org_id: verifiedOrgId,
        loc_name: args.name,
        loc_address: args.address ?? null,
      });
      if (locError) {
        return Response.json({ reply: "No pude agregar esa sede, probá de nuevo.", orgId: verifiedOrgId });
      }
      return Response.json({
        reply: `Sumé "${args.name}". ¿Alguna otra sede, o ya está?`,
        orgId: verifiedOrgId,
      });
    }

    if (call.function.name === "finish_onboarding") {
      if (!verifiedOrgId) {
        return Response.json({ reply: "Todavía no terminé de crear tu negocio — contame primero el nombre y a qué se dedica." });
      }
      // Control maestro — Parte B: ya no hay acceso inmediato — el
      // negocio queda esperando la aprobación del control maestro
      // antes de poder usarse (ver README). El cliente redirige a
      // /dashboard en vez de a la Consola de esa organización.
      return Response.json({
        reply:
          "¡Listo! Ya armamos tu negocio. Un control maestro de la plataforma va a revisar y aprobar tu cuenta en breve — te avisamos apenas esté lista.",
        orgId: verifiedOrgId,
        done: true,
        pending: true,
      });
    }

    return Response.json({ reply: "No pude procesar eso, ¿podés reformularlo?" });
  } catch (err) {
    console.error("[onboarding] error:", err);
    return Response.json({
      reply: "El asistente no está disponible en este momento, probá de nuevo en unos minutos.",
    });
  }
}
