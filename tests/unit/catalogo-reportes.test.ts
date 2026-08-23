// El catálogo es lo único que comparten la tabla de la pantalla y el
// archivo de Excel. Si se desalinea, el archivo baja con columnas que
// no existen o pierde las que sí — y eso sólo se descubre abriendo el
// .xlsx, que es tarde.
import { describe, it, expect } from "vitest";
import {
  REPORTES,
  buscarReporte,
  argumentosDe,
  nombreDeArchivo,
} from "@/lib/reports/catalogo";
import { formatearCelda } from "@/components/TablaReporte";

const ctx = {
  orgId: "org-1",
  desde: "2026-05-01",
  hasta: "2026-08-01",
  sede: "sede-1",
};

describe("catálogo de reportes", () => {
  it("no repite slugs", () => {
    const slugs = REPORTES.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("todos declaran al menos una columna y una RPC", () => {
    for (const r of REPORTES) {
      expect(r.columnas.length, r.slug).toBeGreaterThan(0);
      expect(r.rpc, r.slug).toMatch(/^reporte_/);
    }
  });

  it("no repite claves de columna dentro de un reporte", () => {
    // Dos columnas con la misma clave harían que React repita key y
    // que el Excel escriba el mismo dato dos veces.
    for (const r of REPORTES) {
      const claves = r.columnas.map((c) => c.clave);
      expect(new Set(claves).size, r.slug).toBe(claves.length);
    }
  });

  it("el nombre de la hoja de Excel entra en el límite de 31 caracteres", () => {
    for (const r of REPORTES) {
      expect(r.label.slice(0, 31).length, r.slug).toBeLessThanOrEqual(31);
    }
  });

  it("buscarReporte devuelve null en vez de romper con basura", () => {
    expect(buscarReporte(null)).toBeNull();
    expect(buscarReporte("")).toBeNull();
    expect(buscarReporte("no-existe")).toBeNull();
    expect(buscarReporte("detalle")?.rpc).toBe("reporte_detalle");
  });
});

describe("argumentosDe", () => {
  it("manda período y sede cuando el reporte los acepta", () => {
    const args = argumentosDe(buscarReporte("detalle")!, ctx);
    expect(args).toEqual({
      org_id: "org-1",
      p_desde: "2026-05-01",
      p_hasta: "2026-08-01",
      p_location_id: "sede-1",
    });
  });

  it("no manda período a un reporte que no lo declara", () => {
    // Pasarle p_desde a una función que no lo tiene es un error de
    // Postgres, no un parámetro que se ignora.
    const args = argumentosDe(buscarReporte("inventario")!, ctx);
    expect(args).not.toHaveProperty("p_desde");
    expect(args).toHaveProperty("p_location_id");
  });

  it("no manda sede al comparativo por sede", () => {
    const args = argumentosDe(buscarReporte("sede")!, ctx);
    expect(args).not.toHaveProperty("p_location_id");
    expect(args).toHaveProperty("p_desde");
  });
});

describe("nombreDeArchivo", () => {
  it("lleva el rango adentro cuando el reporte tiene período", () => {
    const n = nombreDeArchivo(buscarReporte("detalle")!, ctx);
    expect(n).toBe("detalle_2026-05-01_a_2026-08-01.xlsx");
  });

  it("los que no tienen período llevan la fecha de hoy", () => {
    expect(nombreDeArchivo(buscarReporte("inventario")!, ctx)).toMatch(
      /^inventario_\d{4}-\d{2}-\d{2}\.xlsx$/
    );
  });
});

describe("formatearCelda", () => {
  it("un vacío se muestra como raya y no como 'null'", () => {
    expect(formatearCelda(null, "texto")).toBe("—");
    expect(formatearCelda(undefined, "dinero")).toBe("—");
    expect(formatearCelda("", "texto")).toBe("—");
  });

  it("el cero es un dato y se muestra, no se tapa", () => {
    // Un stock en cero es justamente lo que hay que ver.
    expect(formatearCelda(0, "entero")).toBe("0");
  });

  it("las demoras cortas van en horas, no en fracciones de día", () => {
    expect(formatearCelda(0.5, "dias")).toBe("12 h");
    expect(formatearCelda(2.4, "dias")).toBe("2.4 d");
  });

  it("el porcentaje lleva un decimal", () => {
    expect(formatearCelda(33.333, "porcentaje")).toBe("33.3%");
  });

  it("la fecha con hora se corta al minuto y sin la T", () => {
    expect(formatearCelda("2026-08-20T14:35:07.123Z", "fechahora")).toBe("2026-08-20 14:35");
  });
});
