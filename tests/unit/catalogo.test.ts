// El catálogo completo, revisado sin tocar la base.
//
// Una herramienta mal formada no rompe sólo esa herramienta: Groq y
// Gemini rechazan el payload entero si algo del esquema no les gusta,
// así que el asistente se queda sin NINGUNA. Esta prueba corre sobre
// las herramientas reales, así que cualquiera que se agregue después
// queda cubierta sola.
import { describe, it, expect } from "vitest";
import { tools, getTool } from "@/lib/ai/tools";
import { toOpenAITool, toGroqTools, toGeminiTools } from "@/lib/ai/tool-schema";

const contiene = (valor: unknown, clave: string): boolean => {
  if (Array.isArray(valor)) return valor.some((v) => contiene(v, clave));
  if (valor && typeof valor === "object") {
    return Object.entries(valor as Record<string, unknown>).some(
      ([k, v]) => k === clave || contiene(v, clave)
    );
  }
  return false;
};

describe("catálogo de herramientas", () => {
  it("no tiene nombres repetidos", () => {
    const nombres = tools.map((t) => t.name);
    expect(new Set(nombres).size).toBe(nombres.length);
  });

  it("todas se pueden buscar por nombre", () => {
    for (const t of tools) expect(getTool(t.name)?.name).toBe(t.name);
  });

  it("todas tienen descripción útil para el modelo", () => {
    for (const t of tools) {
      // Una descripción vacía o de dos palabras deja al orquestador
      // eligiendo a ciegas.
      expect(t.description.length, `${t.name} sin descripción suficiente`).toBeGreaterThan(30);
    }
  });

  it("todas declaran los roles que pueden usarlas", () => {
    for (const t of tools) {
      expect(t.requiredRoles.length, `${t.name} sin roles`).toBeGreaterThan(0);
    }
  });

  it("todas convierten a formato OpenAI sin romperse", () => {
    for (const t of tools) {
      const c = toOpenAITool(t);
      expect(c.type).toBe("function");
      expect(c.function.name).toBe(t.name);
      expect(c.function.parameters).toBeTypeOf("object");
    }
  });

  it("el saneado para Groq deja el esquema sin `pattern`", () => {
    for (const t of toGroqTools(tools.map(toOpenAITool))) {
      expect(contiene(t.function.parameters, "pattern"), `${t.function.name}`).toBe(false);
    }
  });

  it("el saneado para Gemini deja el esquema sin `pattern` ni `additionalProperties`", () => {
    const [grupo] = toGeminiTools(tools.map(toOpenAITool));
    for (const d of grupo.function_declarations) {
      expect(contiene(d.parameters, "pattern"), `${d.name}`).toBe(false);
      expect(contiene(d.parameters, "additionalProperties"), `${d.name}`).toBe(false);
    }
  });

  it("cubre los verbos que cierran un ciclo, no sólo los que abren", () => {
    // Regresión de la segunda auditoría: el catálogo era 9 find + 9
    // create y ni una sola herramienta de cerrar. Si alguna de estas
    // desaparece, el circuito vuelve a quedar abierto.
    for (const n of ["record_payment", "complete_task"]) {
      expect(getTool(n), `falta ${n}`).toBeDefined();
    }
  });
});
