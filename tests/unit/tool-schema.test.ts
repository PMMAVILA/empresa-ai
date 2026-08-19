// Saneado del JSON Schema que se le manda a cada proveedor de IA.
//
// Groq rechaza `pattern` y Gemini rechaza además `additionalProperties`
// — y cuando lo hacen tiran el payload entero, así que una regresión
// acá no rompe una herramienta: deja al asistente sin ninguna. Es
// lógica pura y silenciosa, justo lo que conviene tener cubierto.
import { describe, it, expect } from "vitest";
import { toGroqTools, toGeminiTools, type OpenAITool } from "@/lib/ai/tool-schema";

const herramienta: OpenAITool = {
  type: "function",
  function: {
    name: "create_customer",
    description: "Crea un cliente",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        email: { type: "string", pattern: "^\\S+@\\S+$" },
        // Anidado a propósito: los proveedores rechazan la clave
        // aparezca al nivel que aparezca, no sólo en la raíz.
        direccion: {
          type: "object",
          additionalProperties: false,
          properties: { calle: { type: "string", pattern: "^.+$" } },
        },
        etiquetas: {
          type: "array",
          items: { type: "string", pattern: "^[a-z]+$" },
        },
      },
      required: ["email"],
    },
  },
};

const contiene = (valor: unknown, clave: string): boolean => {
  if (Array.isArray(valor)) return valor.some((v) => contiene(v, clave));
  if (valor && typeof valor === "object") {
    return Object.entries(valor as Record<string, unknown>).some(
      ([k, v]) => k === clave || contiene(v, clave)
    );
  }
  return false;
};

describe("toGroqTools", () => {
  const [saneada] = toGroqTools([herramienta]);

  it("saca `pattern` en todos los niveles", () => {
    expect(contiene(saneada.function.parameters, "pattern")).toBe(false);
  });

  it("conserva `additionalProperties`, que Groq sí acepta", () => {
    expect(contiene(saneada.function.parameters, "additionalProperties")).toBe(true);
  });

  it("no toca el nombre, la descripción ni los campos requeridos", () => {
    expect(saneada.function.name).toBe("create_customer");
    expect(saneada.function.description).toBe("Crea un cliente");
    expect(saneada.function.parameters.required).toEqual(["email"]);
  });

  it("conserva las propiedades anidadas, no sólo las de la raíz", () => {
    const props = saneada.function.parameters.properties as Record<string, any>;
    expect(Object.keys(props)).toEqual(["email", "direccion", "etiquetas"]);
    expect(props.direccion.properties.calle.type).toBe("string");
    expect(props.etiquetas.items.type).toBe("string");
  });

  it("no muta la herramienta original", () => {
    expect(contiene(herramienta.function.parameters, "pattern")).toBe(true);
  });
});

describe("toGeminiTools", () => {
  const [grupo] = toGeminiTools([herramienta]);
  const declarada = grupo.function_declarations[0];

  it("saca `pattern` y `additionalProperties` en todos los niveles", () => {
    expect(contiene(declarada.parameters, "pattern")).toBe(false);
    expect(contiene(declarada.parameters, "additionalProperties")).toBe(false);
  });

  it("envuelve todo en un único function_declarations", () => {
    expect(grupo.function_declarations).toHaveLength(1);
    expect(declarada.name).toBe("create_customer");
  });

  it("no muta la herramienta original", () => {
    expect(contiene(herramienta.function.parameters, "additionalProperties")).toBe(true);
  });
});
