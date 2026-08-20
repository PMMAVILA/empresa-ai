// El formato de los mensajes del asistente. El texto viene de un
// modelo de lenguaje, así que lo importante acá no es sólo que la
// negrita funcione: es que nada de lo que llegue pueda convertirse en
// marcado ejecutable.
import { describe, it, expect } from "vitest";
import { parseInline } from "@/components/RichText";

/** Aplana los nodos a una descripción simple para poder afirmar sobre ellos. */
function planos(nodos: ReturnType<typeof parseInline>) {
  return nodos.map((n: any) => {
    const tipo = typeof n.type === "string" ? n.type : "texto";
    const hijo = n.props?.children;
    return { tipo, texto: typeof hijo === "string" ? hijo : "" };
  });
}

describe("parseInline", () => {
  it("convierte **negrita** en un <strong>", () => {
    const r = planos(parseInline("total **S/ 340,00** hoy"));
    expect(r.find((x) => x.tipo === "strong")?.texto).toBe("S/ 340,00");
  });

  it("convierte `código` en un <code>", () => {
    const r = planos(parseInline("usá `record_payment` para eso"));
    expect(r.find((x) => x.tipo === "code")?.texto).toBe("record_payment");
  });

  it("conserva el texto que no lleva marcas", () => {
    const r = planos(parseInline("sin ningún formato"));
    expect(r.map((x) => x.texto).join("")).toBe("sin ningún formato");
  });

  it("no rompe con asteriscos sueltos o sin cerrar", () => {
    for (const entrada of ["2 * 3 = 6", "**sin cerrar", "una ** dos ** tres", "``"]) {
      expect(() => parseInline(entrada)).not.toThrow();
      const r = planos(parseInline(entrada));
      expect(r.map((x) => x.texto).join("").length).toBeGreaterThan(0);
    }
  });

  it("nunca produce HTML crudo: el marcado que llegue queda como texto", () => {
    // Si esto alguna vez pasara por dangerouslySetInnerHTML, sería una
    // inyección servida por el propio modelo.
    const entrada = '<img src=x onerror="alert(1)"> y <script>alert(2)</script>';
    const r = planos(parseInline(entrada));
    const tipos = r.map((x) => x.tipo);
    expect(tipos.every((t) => t === "texto")).toBe(true);
    expect(r.map((x) => x.texto).join("")).toBe(entrada);
  });

  it("no deja que la negrita se coma un bloque entero", () => {
    // Un solo par de ** con mucho texto en el medio es negrita; dos
    // pares separados no deben fundirse en uno.
    const r = planos(parseInline("**uno** normal **dos**"));
    expect(r.filter((x) => x.tipo === "strong").map((x) => x.texto)).toEqual(["uno", "dos"]);
  });
});
