// Formato de importes. Acá vivieron cinco errores encontrados con
// datos reales (soles mostrados como dólares, Math.round() comiéndose
// los céntimos, agregados sobre conjuntos con monedas mezcladas), así
// que es la lógica pura que más se gana en cubrir.
import { describe, it, expect } from "vitest";
import { money, monedaComun, mezclaMonedas, MONEDA_POR_DEFECTO } from "@/lib/money";

describe("money", () => {
  it("usa soles por defecto, no dólares", () => {
    expect(money(1234.5)).toContain("S/");
    expect(money(1234.5)).not.toContain("$");
  });

  it("nunca pierde los céntimos", () => {
    // El caso que originó la regla: totales como 52.45 en la base
    // que se mostraban redondeados a 52.
    expect(money(52.45)).toMatch(/52[.,]45/);
    expect(money(0.05)).toMatch(/0[.,]05/);
  });

  it("muestra siempre dos decimales, incluso en importes redondos", () => {
    expect(money(100)).toMatch(/100[.,]00/);
  });

  it("respeta la moneda de la transacción cuando no es la default", () => {
    expect(money(10, "USD")).not.toEqual(money(10, "PEN"));
  });

  it("formatea negativos sin romper", () => {
    expect(money(-52.45)).toMatch(/52[.,]45/);
    expect(money(-52.45)).toMatch(/-|−/);
  });

  it("cae a un texto legible si el código de moneda no existe", () => {
    // Intl tira RangeError con un código inválido: antes que romper la
    // pantalla entera, se muestra el código tal cual.
    expect(money(52.45, "NOPE")).toBe("NOPE 52.45");
  });
});

describe("monedaComun", () => {
  it("devuelve la moneda cuando todas las filas coinciden", () => {
    expect(monedaComun([{ currency: "USD" }, { currency: "USD" }])).toBe("USD");
  });

  it("trata la ausencia de moneda como el default", () => {
    expect(monedaComun([{ currency: null }, { currency: "PEN" }])).toBe("PEN");
    expect(monedaComun([{}, {}])).toBe(MONEDA_POR_DEFECTO);
  });

  it("cae al default si el conjunto mezcla monedas, en vez de inventar una conversión", () => {
    expect(monedaComun([{ currency: "USD" }, { currency: "PEN" }])).toBe(
      MONEDA_POR_DEFECTO
    );
  });

  it("sobre un conjunto vacío devuelve el default", () => {
    expect(monedaComun([])).toBe(MONEDA_POR_DEFECTO);
  });
});

describe("mezclaMonedas", () => {
  it("avisa cuando la suma mostrada no es confiable", () => {
    expect(mezclaMonedas([{ currency: "USD" }, { currency: "PEN" }])).toBe(true);
  });

  it("no avisa cuando hay una sola moneda", () => {
    expect(mezclaMonedas([{ currency: "PEN" }, { currency: null }])).toBe(false);
    expect(mezclaMonedas([])).toBe(false);
  });
});
