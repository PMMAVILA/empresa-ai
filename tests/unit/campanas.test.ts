// Motor de campañas. Es aritmética con reglas de vigencia — el tipo de
// código que falla en silencio y sólo se descubre cuando un cliente
// reclama que le cobraron de más. Todo se prueba sin base.
import { describe, it, expect } from "vitest";
import { calcularAjustes, diaIso, type Campana } from "@/lib/campaigns/engine";

const linea = (over: Partial<Parameters<typeof calcularAjustes>[0]["lineas"][0]> = {}) => ({
  index: 0,
  product_id: "prod-1",
  quantity: 2,
  unit_price: 100,
  ...over,
});

const base: Campana = { id: "c1", name: "Diez por ciento", kind: "percent", value: 0.1 };

describe("diaIso", () => {
  it("cuenta el domingo como 7, no como 0", () => {
    // 2026-08-23 es domingo.
    expect(diaIso("2026-08-23")).toBe(7);
    expect(diaIso("2026-08-24")).toBe(1); // lunes
  });

  it("no se corre de día por zona horaria", () => {
    // Con `new Date("2026-08-24")` el navegador interpreta UTC y en
    // Perú (UTC-5) esto daría domingo. Tiene que dar lunes.
    expect(diaIso("2026-08-24")).toBe(1);
  });
});

describe("calcularAjustes — tipos de descuento", () => {
  it("porcentaje sobre el importe de la línea", () => {
    const r = calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [base]);
    expect(r[0].amount).toBe(20); // 10% de 200
    expect(r[0].campaign_id).toBe("c1");
  });

  it("monto fijo por unidad, no por línea", () => {
    // "S/ 5 de descuento" no puede depender de cuántas se lleven.
    const c: Campana = { ...base, kind: "fixed_amount", value: 5 };
    const r = calcularAjustes({ fecha: "2026-08-20", lineas: [linea({ quantity: 3 })] }, [c]);
    expect(r[0].amount).toBe(15);
  });

  it("precio especial calcula la diferencia contra el precio de lista", () => {
    const c: Campana = { ...base, kind: "fixed_price", value: 80 };
    const r = calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [c]);
    expect(r[0].amount).toBe(40); // (100 - 80) × 2
  });

  it("un precio especial más caro que el actual no sube el precio", () => {
    const c: Campana = { ...base, kind: "fixed_price", value: 150 };
    const r = calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [c]);
    expect(r).toHaveLength(0);
  });

  it("nunca rebaja más que el importe de la línea", () => {
    const c: Campana = { ...base, kind: "fixed_amount", value: 999 };
    const r = calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [c]);
    expect(r[0].amount).toBe(200);
  });
});

describe("calcularAjustes — vigencia", () => {
  it("respeta el rango de fechas", () => {
    const c: Campana = { ...base, starts_on: "2026-08-01", ends_on: "2026-08-15" };
    expect(calcularAjustes({ fecha: "2026-08-10", lineas: [linea()] }, [c])).toHaveLength(1);
    expect(calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [c])).toHaveLength(0);
    expect(calcularAjustes({ fecha: "2026-07-31", lineas: [linea()] }, [c])).toHaveLength(0);
  });

  it("sin fechas es permanente", () => {
    expect(calcularAjustes({ fecha: "2030-01-01", lineas: [linea()] }, [base])).toHaveLength(1);
  });

  it("aplica sólo los días indicados", () => {
    // Martes de 2x1: 2026-08-25 es martes, 2026-08-26 miércoles.
    const c: Campana = { ...base, weekdays: [2] };
    expect(calcularAjustes({ fecha: "2026-08-25", lineas: [linea()] }, [c])).toHaveLength(1);
    expect(calcularAjustes({ fecha: "2026-08-26", lineas: [linea()] }, [c])).toHaveLength(0);
  });

  it("no aplica si está desactivada", () => {
    const c: Campana = { ...base, active: false };
    expect(calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [c])).toHaveLength(0);
  });

  it("respeta la compra mínima sobre el total de la venta, no de la línea", () => {
    const c: Campana = { ...base, min_amount: 300 };
    const unaLinea = { fecha: "2026-08-20", lineas: [linea()] };
    const dosLineas = {
      fecha: "2026-08-20",
      lineas: [linea(), linea({ index: 1 })],
    };
    expect(calcularAjustes(unaLinea, [c])).toHaveLength(0); // 200 < 300
    expect(calcularAjustes(dosLineas, [c])).toHaveLength(2); // 400 ≥ 300
  });
});

describe("calcularAjustes — códigos", () => {
  const conCodigo: Campana = { ...base, codes: [{ code: "MGR-01" }] };

  it("sin código, una campaña que exige código no aplica", () => {
    expect(calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [conCodigo])).toHaveLength(0);
  });

  it("con el código correcto aplica y lo deja registrado", () => {
    const r = calcularAjustes(
      { fecha: "2026-08-20", codigo: "MGR-01", lineas: [linea()] },
      [conCodigo]
    );
    expect(r[0].code_used).toBe("MGR-01");
  });

  it("no distingue mayúsculas ni espacios sobrantes", () => {
    const r = calcularAjustes(
      { fecha: "2026-08-20", codigo: "  mgr-01 ", lineas: [linea()] },
      [conCodigo]
    );
    expect(r).toHaveLength(1);
  });

  it("un código agotado deja de habilitar", () => {
    const c: Campana = { ...base, codes: [{ code: "REF-9", max_uses: 3, used_count: 3 }] };
    expect(
      calcularAjustes({ fecha: "2026-08-20", codigo: "REF-9", lineas: [linea()] }, [c])
    ).toHaveLength(0);
  });

  it("un código desactivado no habilita aunque la campaña siga viva", () => {
    const c: Campana = { ...base, codes: [{ code: "REF-9", active: false }] };
    expect(
      calcularAjustes({ fecha: "2026-08-20", codigo: "REF-9", lineas: [linea()] }, [c])
    ).toHaveLength(0);
  });
});

describe("calcularAjustes — alcance", () => {
  it("respeta las sedes cuando la campaña las limita", () => {
    const c: Campana = { ...base, location_ids: ["sede-a"] };
    expect(
      calcularAjustes({ fecha: "2026-08-20", location_id: "sede-a", lineas: [linea()] }, [c])
    ).toHaveLength(1);
    expect(
      calcularAjustes({ fecha: "2026-08-20", location_id: "sede-b", lineas: [linea()] }, [c])
    ).toHaveLength(0);
  });

  it("respeta los productos cuando la campaña los limita", () => {
    const c: Campana = { ...base, product_ids: ["prod-1"] };
    const r = calcularAjustes(
      { fecha: "2026-08-20", lineas: [linea(), linea({ index: 1, product_id: "prod-9" })] },
      [c]
    );
    expect(r).toHaveLength(1);
    expect(r[0].index).toBe(0);
  });

  it("una línea sin producto no entra en una campaña por producto", () => {
    const c: Campana = { ...base, product_ids: ["prod-1"] };
    expect(
      calcularAjustes({ fecha: "2026-08-20", lineas: [linea({ product_id: null })] }, [c])
    ).toHaveLength(0);
  });
});

describe("calcularAjustes — varias campañas", () => {
  it("no acumula: gana la que más rebaja", () => {
    // Acumular dos promociones inocentes puede dejar el precio en cero.
    const diez: Campana = { ...base, id: "c1", value: 0.1 };
    const treinta: Campana = { ...base, id: "c2", name: "Treinta", value: 0.3 };
    const r = calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [diez, treinta]);
    expect(r).toHaveLength(1);
    expect(r[0].campaign_id).toBe("c2");
    expect(r[0].amount).toBe(60);
  });

  it("cada línea elige su mejor campaña por separado", () => {
    const general: Campana = { ...base, id: "c1", value: 0.1 };
    const soloProd9: Campana = {
      ...base, id: "c2", name: "Sólo 9", value: 0.5, product_ids: ["prod-9"],
    };
    const r = calcularAjustes(
      { fecha: "2026-08-20", lineas: [linea(), linea({ index: 1, product_id: "prod-9" })] },
      [general, soloProd9]
    );
    expect(r.find((a) => a.index === 0)?.campaign_id).toBe("c1");
    expect(r.find((a) => a.index === 1)?.campaign_id).toBe("c2");
  });

  it("sin campañas no devuelve nada", () => {
    expect(calcularAjustes({ fecha: "2026-08-20", lineas: [linea()] }, [])).toEqual([]);
  });
});
