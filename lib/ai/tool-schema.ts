import { z } from "zod";
import type { AgentTool } from "./tools/types";

export type OpenAITool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

// Convierte el inputSchema (zod) de una herramienta al formato de
// function-calling OpenAI-compatible, usando z.toJSONSchema — nativo
// de zod 4, sin dependencias nuevas.
export function toOpenAITool(tool: AgentTool): OpenAITool {
  const schema = z.toJSONSchema(tool.inputSchema) as Record<string, unknown>;
  delete schema.$schema;
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: schema,
    },
  };
}

// Elimina, de forma recursiva, palabras clave de JSON Schema que
// ciertos proveedores no aceptan. La validación real de esos campos
// siempre pasa por el .parse() de zod dentro de cada tool.execute(),
// así que sacárselas de lo que ve el modelo no resta seguridad.
function stripSchemaKeys(value: unknown, keys: string[]): unknown {
  if (Array.isArray(value)) return value.map((v) => stripSchemaKeys(v, keys));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !keys.includes(key))
        .map(([key, val]) => [key, stripSchemaKeys(val, keys)])
    );
  }
  return value;
}

// Groq valida el JSON Schema del tool con un validador estricto que
// rechaza el "pattern" (regex) que z.email() genera para el campo
// email — el regex es válido, pero no en el dialecto que Groq espera.
export function toGroqTools(tools: OpenAITool[]): OpenAITool[] {
  return tools.map((t) => ({
    ...t,
    function: {
      ...t.function,
      parameters: stripSchemaKeys(t.function.parameters, ["pattern"]) as Record<
        string,
        unknown
      >,
    },
  }));
}

// Gemini usa un subconjunto de OpenAPI 3.0 para sus function
// declarations: no reconoce "additionalProperties" (rechaza el
// payload entero si aparece en cualquier nivel) ni "pattern".
export function toGeminiTools(tools: OpenAITool[]) {
  return [
    {
      function_declarations: tools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        parameters: stripSchemaKeys(t.function.parameters, [
          "additionalProperties",
          "pattern",
        ]),
      })),
    },
  ];
}
