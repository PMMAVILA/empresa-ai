// El resumen y los consejos de Reportes. Son afirmaciones sobre la
// plata de alguien — "tu margen es ajustado", "sacá esa campaña" — así
// que lo que importa no es que salga texto sino que no salga cuando el
// dato no lo sostiene.
import { describe, it, expect } from "vitest";
import { contarLaHistoria, proyeccion, type ResumenPeriodo } from "@/lib/reports/consejos";

const resumen = (over: Partial<ResumenPeriodo> = {}): ResumenPeriodo => ({
  ingresos: 100_000,
  egresos: 60_000,
  utilidad: 40_000,
  ventas: 400,
  ticket_promedio: 250,
  descuentos: 5_000,
  ...over,
});

/** Serie de n días con ingresos constantes, empezando un lunes. */
const serie = (n: number, ingresos = 1000, desde = "2026-01-05") => {
  const [a, m, d] = desde.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const f = new Date(a, m - 1, d + i);
    const iso = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(
      f.getDate()
    ).padStart(2, "0")}`;
    return { dia: iso, ingresos, ventas: 4 };
  });
};

describe("proyeccion", () => {
  it("no proyecta con menos de 90 días", () => {
    // Es la regla que evita presentar ruido con cara de pronóstico.
    expect(proyeccion(serie(89))).toBeNull();
    expect(proyeccion(serie(30))).toBeNull();
  });

  it("proyecta el mismo nivel cuando la serie es plana", () => {
    const p = proyeccion(serie(90, 1000));
    expect(p).not.toBeNull();
    expect(p!.porDia).toBe(1000);
    expect(p!.total).toBe(30_000);
  });

  it("sigue la pendiente cuando la serie crece", () => {
    const creciente = serie(120).map((d, i) => ({ ...d, ingresos: 1000 + i * 10 }));
    const p = proyeccion(creciente)!;
    // El último día real vale 2190; la proyección tiene que estar por
    // encima de eso, no volver al promedio.
    expect(p.porDia).toBeGreaterThan(2190);
  });

  it("nunca proyecta ingresos negativos", () => {
    const cayendo = serie(120).map((d, i) => ({ ...d, ingresos: Math.max(0, 500 - i * 10) }));
    const p = proyeccion(cayendo)!;
    expect(p.total).toBeGreaterThanOrEqual(0);
  });

  it("no promete confianza alta ni con medio año de datos", () => {
    expect(proyeccion(serie(200))!.confianza).toBe("media");
    expect(proyeccion(serie(95))!.confianza).toBe("baja");
  });
});

describe("contarLaHistoria — sin datos", () => {
  it("no inventa nada cuando no hubo ventas", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 0, egresos: 0, utilidad: 0, ventas: 0, descuentos: 0 }),
      porDia: [],
    });
    expect(h.titular).toMatch(/sin ventas/i);
    expect(h.parrafos).toHaveLength(1);
    expect(h.consejos).toHaveLength(1);
  });
});

describe("contarLaHistoria — crecimiento", () => {
  it("dice que creció cuando creció", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 120_000 }),
      anterior: resumen({ ingresos: 100_000 }),
      porDia: serie(30),
    });
    expect(h.titular).toMatch(/crecieron \+20\.0%/);
  });

  it("dice que cayó cuando cayó", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 80_000 }),
      anterior: resumen({ ingresos: 100_000 }),
      porDia: serie(30),
    });
    expect(h.titular).toMatch(/cayeron -20\.0%/);
  });

  it("una variación de menos del 5% es 'estable', no una noticia", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 102_000 }),
      anterior: resumen({ ingresos: 100_000 }),
      porDia: serie(30),
    });
    expect(h.titular).toMatch(/estables/);
  });

  it("sin período anterior no compara contra nada", () => {
    const h = contarLaHistoria({ actual: resumen(), anterior: null, porDia: serie(30) });
    expect(h.titular).not.toMatch(/crecieron|cayeron/);
  });
});

describe("contarLaHistoria — margen", () => {
  it("avisa cuando el período cerró en pérdida", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 50_000, egresos: 70_000, utilidad: -20_000 }),
      porDia: serie(30),
    });
    expect(h.consejos.join(" ")).toMatch(/pérdida/i);
  });

  it("avisa de margen ajustado por debajo del 15%", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 100_000, egresos: 90_000, utilidad: 10_000 }),
      porDia: serie(30),
    });
    expect(h.consejos.join(" ")).toMatch(/margen del 10\.0% es ajustado/);
  });

  it("no dice nada del margen cuando es sano", () => {
    const h = contarLaHistoria({ actual: resumen(), porDia: serie(30) });
    expect(h.consejos.join(" ")).not.toMatch(/ajustado|pérdida/i);
  });
});

describe("contarLaHistoria — días de la semana", () => {
  it("identifica el mejor y el peor día", () => {
    // Serie de 28 días arrancando lunes: los sábados valen el triple.
    const dias = serie(28).map((d) => {
      const [a, m, x] = d.dia.split("-").map(Number);
      const dow = new Date(a, m - 1, x).getDay();
      return { ...d, ingresos: dow === 6 ? 3000 : 1000 };
    });
    const h = contarLaHistoria({ actual: resumen(), porDia: dias });
    expect(h.parrafos.join(" ")).toMatch(/mejor día de la semana es el sábado/);
  });

  it("no habla de la semana con menos de 7 días", () => {
    const h = contarLaHistoria({ actual: resumen(), porDia: serie(5) });
    expect(h.parrafos.join(" ")).not.toMatch(/mejor día de la semana/);
  });
});

describe("contarLaHistoria — campañas", () => {
  const porDia = serie(30);

  it("ordena por retorno y señala la menos eficiente", () => {
    const h = contarLaHistoria({
      actual: resumen(),
      porDia,
      porCampana: [
        { campana: "Buena", descuento: 1000, ingreso_atribuido: 20_000 },
        { campana: "Floja", descuento: 5000, ingreso_atribuido: 8_000 },
      ],
    });
    expect(h.parrafos.join(" ")).toMatch(/más eficiente es "Buena"/);
    expect(h.consejos.join(" ")).toMatch(/"Floja"/);
  });

  it("avisa cuando los descuentos pasan el 15% de lo facturado", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 100_000 }),
      porDia,
      porCampana: [{ campana: "Todo el año", descuento: 25_000, ingreso_atribuido: 90_000 }],
    });
    expect(h.consejos.join(" ")).toMatch(/dejan de ser promoción/);
  });

  it("sugiere probar una campaña cuando no hubo ningún descuento", () => {
    const h = contarLaHistoria({
      actual: resumen({ descuentos: 0 }),
      porDia,
      porCampana: [],
    });
    expect(h.consejos.join(" ")).toMatch(/campaña acotada al día más flojo/);
  });
});

describe("contarLaHistoria — concentración y sedes", () => {
  it("avisa cuando un producto explica más del 40%", () => {
    const h = contarLaHistoria({
      actual: resumen({ ingresos: 100_000 }),
      porDia: serie(30),
      porProducto: [{ producto: "Oud 100ml", ingresos: 55_000, unidades: 200 }],
    });
    expect(h.consejos.join(" ")).toMatch(/no puede faltar/);
  });

  it("compara sedes sólo cuando hay más de una con ventas", () => {
    const una = contarLaHistoria({
      actual: resumen(),
      porDia: serie(30),
      porSede: [{ sede: "Centro", ingresos: 100_000, utilidad: 40_000 }],
    });
    expect(una.parrafos.join(" ")).not.toMatch(/Entre sedes/);

    const dos = contarLaHistoria({
      actual: resumen(),
      porDia: serie(30),
      porSede: [
        { sede: "Centro", ingresos: 100_000, utilidad: 40_000 },
        { sede: "Miraflores", ingresos: 30_000, utilidad: 8_000 },
      ],
    });
    expect(dos.parrafos.join(" ")).toMatch(/Entre sedes/);
    expect(dos.consejos.join(" ")).toMatch(/Miraflores factura bastante menos/);
  });
});

describe("contarLaHistoria — proyección en el texto", () => {
  it("no menciona proyección con pocos días", () => {
    const h = contarLaHistoria({ actual: resumen(), porDia: serie(30) });
    expect(h.parrafos.join(" ")).not.toMatch(/próximos 30/);
  });

  it("la menciona con un trimestre cargado, aclarando que no es pronóstico", () => {
    const h = contarLaHistoria({ actual: resumen(), porDia: serie(92) });
    expect(h.parrafos.join(" ")).toMatch(/no un pronóstico/);
  });
});
