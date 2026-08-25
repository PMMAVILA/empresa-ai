// Reglas de comprobantes. Lo que se prueba acá no es aritmética
// bonita: es lo que SUNAT rechaza días después de emitido, cuando el
// cliente ya se fue del mostrador y hay que anular y reemitir.
import { describe, it, expect } from "vitest";
import {
  rucValido,
  dniValido,
  documentoValido,
  problemasDelComprobante,
  numeroFormateado,
  serieValida,
  serieSugerida,
  importeEnLetras,
  TOPE_BOLETA_SIN_DOCUMENTO,
} from "@/lib/facturacion/documento";

describe("rucValido", () => {
  it("acepta RUCs reales", () => {
    // Dígito verificador calculado por módulo 11 sobre RUCs de
    // ejemplo con prefijo válido.
    expect(rucValido("20100070970")).toBe(true); // 20 = persona jurídica
    expect(rucValido("10426058176")).toBe(true); // 10 = persona natural
    expect(rucValido("20601295254")).toBe(true);
  });

  it("rechaza un dígito verificador que no cierra", () => {
    expect(rucValido("20100070971")).toBe(false);
  });

  it("rechaza prefijos que no existen", () => {
    // Sólo 10, 15, 17 y 20 son tipos de contribuyente reales. Un 30
    // no existe aunque el módulo 11 dé bien de casualidad.
    expect(rucValido("30100070970")).toBe(false);
    expect(rucValido("99999999999")).toBe(false);
  });

  it("rechaza longitudes que no son once", () => {
    expect(rucValido("2010007097")).toBe(false);
    expect(rucValido("201000709700")).toBe(false);
    expect(rucValido("")).toBe(false);
  });

  it("rechaza letras y no explota con basura", () => {
    expect(rucValido("2010007097A")).toBe(false);
    expect(rucValido(undefined as unknown as string)).toBe(false);
  });

  it("tolera espacios alrededor", () => {
    expect(rucValido("  20100070970  ")).toBe(true);
  });
});

describe("dniValido", () => {
  it("son ocho dígitos, ni más ni menos", () => {
    expect(dniValido("12345678")).toBe(true);
    expect(dniValido("1234567")).toBe(false);
    expect(dniValido("123456789")).toBe(false);
    expect(dniValido("1234567A")).toBe(false);
  });
});

describe("documentoValido", () => {
  it("sin documento siempre pasa", () => {
    expect(documentoValido("sin_documento", "")).toBe(true);
  });

  it("carné y pasaporte aceptan alfanumérico", () => {
    expect(documentoValido("ce", "001234567")).toBe(true);
    expect(documentoValido("pasaporte", "AB1234567")).toBe(true);
    expect(documentoValido("ce", "12")).toBe(false);
  });
});

describe("problemasDelComprobante — factura", () => {
  const conRuc = { tipo_doc: "ruc" as const, numero_doc: "20100070970", nombre: "ACME SAC" };

  it("una factura bien armada no tiene problemas", () => {
    expect(problemasDelComprobante("factura", conRuc, 500)).toEqual([]);
  });

  it("no deja emitir factura sin RUC", () => {
    const p = problemasDelComprobante(
      "factura",
      { tipo_doc: "dni", numero_doc: "12345678", nombre: "Juan" },
      500
    );
    expect(p[0]).toMatch(/sólo se puede emitir con RUC/);
  });

  it("avisa cuando el RUC no cierra, con el número a la vista", () => {
    const p = problemasDelComprobante("factura", { ...conRuc, numero_doc: "20100070971" }, 500);
    expect(p[0]).toMatch(/20100070971 no es válido/);
  });

  it("exige razón social", () => {
    const p = problemasDelComprobante("factura", { ...conRuc, nombre: "" }, 500);
    expect(p.join(" ")).toMatch(/razón social/);
  });
});

describe("problemasDelComprobante — boleta", () => {
  it("por debajo del tope no necesita comprador", () => {
    const p = problemasDelComprobante("boleta", { tipo_doc: "sin_documento" }, 120);
    expect(p).toEqual([]);
  });

  it("justo en el tope todavía no lo exige", () => {
    // El reglamento dice "que superen" — 700 exacto no supera.
    const p = problemasDelComprobante(
      "boleta",
      { tipo_doc: "sin_documento" },
      TOPE_BOLETA_SIN_DOCUMENTO
    );
    expect(p).toEqual([]);
  });

  it("pasando el tope exige identificar al comprador", () => {
    const p = problemasDelComprobante(
      "boleta",
      { tipo_doc: "sin_documento" },
      TOPE_BOLETA_SIN_DOCUMENTO + 0.01
    );
    expect(p.join(" ")).toMatch(/tiene que identificar al comprador/);
  });

  it("pasando el tope y con DNI completo, pasa", () => {
    const p = problemasDelComprobante(
      "boleta",
      { tipo_doc: "dni", numero_doc: "12345678", nombre: "Rosa Quispe" },
      1500
    );
    expect(p).toEqual([]);
  });

  it("con RUC manda a emitir factura", () => {
    const p = problemasDelComprobante(
      "boleta",
      { tipo_doc: "ruc", numero_doc: "20100070970", nombre: "ACME SAC" },
      300
    );
    expect(p.join(" ")).toMatch(/corresponde emitir factura/);
  });
});

describe("problemasDelComprobante — generales", () => {
  it("un importe en cero nunca es un comprobante", () => {
    const p = problemasDelComprobante("boleta", { tipo_doc: "sin_documento" }, 0);
    expect(p.join(" ")).toMatch(/importe cero/);
  });

  it("un documento mal escrito se marca aunque el tipo no lo exija", () => {
    const p = problemasDelComprobante(
      "nota_venta",
      { tipo_doc: "dni", numero_doc: "123", nombre: "Juan" },
      100
    );
    expect(p.join(" ")).toMatch(/no tiene un formato válido/);
  });
});

describe("numeración", () => {
  it("el correlativo va con ocho dígitos", () => {
    expect(numeroFormateado("B001", 123)).toBe("B001-00000123");
    expect(numeroFormateado("F001", 1)).toBe("F001-00000001");
  });

  it("no recorta un correlativo que pasó los ocho dígitos", () => {
    expect(numeroFormateado("B001", 123456789)).toBe("B001-123456789");
  });

  it("la serie tiene que llevar el prefijo del tipo", () => {
    expect(serieValida("boleta", "B001")).toBe(true);
    expect(serieValida("factura", "F001")).toBe(true);
    // Una boleta con serie F es lo que SUNAT rechaza.
    expect(serieValida("boleta", "F001")).toBe(false);
    expect(serieValida("factura", "0001")).toBe(false);
    expect(serieValida("boleta", "B01")).toBe(false);
  });

  it("acepta la serie en minúscula", () => {
    expect(serieValida("boleta", "b001")).toBe(true);
  });

  it("sugiere la primera serie de cada tipo", () => {
    expect(serieSugerida("boleta")).toBe("B001");
    expect(serieSugerida("factura", 2)).toBe("F002");
    expect(serieSugerida("nota_venta")).toBe("NV001");
  });
});

describe("importeEnLetras", () => {
  it("arma la frase completa del comprobante", () => {
    expect(importeEnLetras(120.5)).toBe("SON: CIENTO VEINTE CON 50/100 SOLES");
  });

  it("cien exacto es CIEN, con algo atrás es CIENTO", () => {
    expect(importeEnLetras(100)).toMatch(/^SON: CIEN CON 00\/100/);
    expect(importeEnLetras(101)).toMatch(/^SON: CIENTO UNO CON/);
  });

  it("los veintitantos van juntos y con acento", () => {
    expect(importeEnLetras(22)).toMatch(/VEINTIDÓS/);
    expect(importeEnLetras(23)).toMatch(/VEINTITRÉS/);
    expect(importeEnLetras(26)).toMatch(/VEINTISÉIS/);
    expect(importeEnLetras(24)).toMatch(/VEINTICUATRO/);
  });

  it("de treinta para arriba va con Y", () => {
    expect(importeEnLetras(31)).toMatch(/TREINTA Y UNO/);
    expect(importeEnLetras(99)).toMatch(/NOVENTA Y NUEVE/);
  });

  it("mil se dice MIL, no UNO MIL", () => {
    expect(importeEnLetras(1000)).toMatch(/^SON: MIL CON/);
    expect(importeEnLetras(1500)).toMatch(/^SON: MIL QUINIENTOS CON/);
    expect(importeEnLetras(2000)).toMatch(/^SON: DOS MIL CON/);
  });

  it("veintiún mil, no veintiuno mil", () => {
    expect(importeEnLetras(21000)).toMatch(/^SON: VEINTIÚN MIL CON/);
  });

  it("treinta y un mil va sin tilde: son palabras separadas", () => {
    expect(importeEnLetras(31000)).toMatch(/^SON: TREINTA Y UN MIL CON/);
    expect(importeEnLetras(21_000_000)).toMatch(/^SON: VEINTIÚN MILLONES CON/);
  });

  it("millones en singular y plural", () => {
    expect(importeEnLetras(1_000_000)).toMatch(/^SON: UN MILLÓN CON/);
    expect(importeEnLetras(2_000_000)).toMatch(/^SON: DOS MILLONES CON/);
  });

  it("redondea antes de partir los centavos", () => {
    // 120.999 no puede dar "CIENTO VEINTE CON 100/100".
    expect(importeEnLetras(120.999)).toBe("SON: CIENTO VEINTIUNO CON 00/100 SOLES");
  });

  it("el cero no rompe", () => {
    expect(importeEnLetras(0)).toBe("SON: CERO CON 00/100 SOLES");
  });

  it("acepta otra moneda", () => {
    expect(importeEnLetras(50, "DÓLARES AMERICANOS")).toMatch(/DÓLARES AMERICANOS$/);
  });

  it("un negativo se toma por su valor absoluto en vez de romper", () => {
    expect(importeEnLetras(-50.25)).toBe("SON: CINCUENTA CON 25/100 SOLES");
  });
});

// ── El adaptador de emisión ──────────────────────────────────────
// `armarPayload` es donde se traduce nuestro modelo al que espera el
// proveedor. Un campo mal mapeado no rompe nada acá: rompe en SUNAT,
// dos días después.
import { armarPayload, totalesCierran, type Comprobante } from "@/lib/facturacion/emisor";

const comprobante = (over: Partial<Comprobante> = {}): Comprobante => ({
  tipo: "boleta",
  serie: "B001",
  correlativo: 7,
  fecha: "2026-08-24",
  moneda: "PEN",
  cliente_tipo_doc: "dni",
  cliente_numero_doc: "12345678",
  cliente_nombre: "Rosa Quispe",
  subtotal: 100,
  igv: 18,
  total: 118,
  descuento_total: 0,
  lineas: [
    {
      descripcion: "Perfume 50ml",
      cantidad: 2,
      precio_unitario: 59,
      subtotal: 100,
      igv: 18,
      descuento: 0,
    },
  ],
  ...over,
});

describe("armarPayload", () => {
  it("usa los códigos del catálogo de SUNAT, no los nuestros", () => {
    const p = armarPayload(comprobante());
    expect(p.tipo_de_comprobante).toBe("03"); // boleta
    expect(p.cliente_tipo_de_documento).toBe("1"); // DNI

    const f = armarPayload(
      comprobante({ tipo: "factura", cliente_tipo_doc: "ruc", cliente_numero_doc: "20100070970" })
    );
    expect(f.tipo_de_comprobante).toBe("01");
    expect(f.cliente_tipo_de_documento).toBe("6");
  });

  it("no deja mandar a SUNAT un documento interno", () => {
    expect(() => armarPayload(comprobante({ tipo: "nota_venta" }))).toThrow(/documento interno/);
    expect(() => armarPayload(comprobante({ tipo: "ticket" }))).toThrow(/documento interno/);
  });

  it("una boleta sin comprador va con cadena vacía, no con null", () => {
    // El proveedor rechaza el null; SUNAT acepta la boleta sin
    // identificar por debajo del tope.
    const p = armarPayload(
      comprobante({ cliente_tipo_doc: "sin_documento", cliente_numero_doc: null, cliente_nombre: null })
    );
    expect(p.cliente_numero_de_documento).toBe("");
    expect(p.cliente_denominacion).toBe("VARIOS");
    expect(p.cliente_tipo_de_documento).toBe("0");
  });

  it("mete el importe en letras en las observaciones", () => {
    const p = armarPayload(comprobante());
    expect(String(p.observaciones)).toMatch(/SON: CIENTO DIECIOCHO CON 00\/100 SOLES/);
  });

  it("el valor unitario sale del subtotal con descuento, no del precio de lista", () => {
    // Si se usara el precio de lista, los totales del comprobante no
    // cerrarían con las líneas y SUNAT lo rechaza.
    const p = armarPayload(
      comprobante({
        subtotal: 80,
        igv: 14.4,
        total: 94.4,
        descuento_total: 20,
        lineas: [
          {
            descripcion: "Perfume",
            cantidad: 2,
            precio_unitario: 59,
            subtotal: 80,
            igv: 14.4,
            descuento: 20,
          },
        ],
      })
    );
    const item = (p.items as Record<string, unknown>[])[0];
    expect(item.valor_unitario).toBe(40); // 80 / 2, no 59
    expect(item.descuento).toBe(20);
  });

  it("la serie se manda en mayúscula", () => {
    expect(armarPayload(comprobante({ serie: "b001" })).serie).toBe("B001");
  });

  it("no divide por cero si una línea viene sin cantidad", () => {
    const p = armarPayload(
      comprobante({
        lineas: [{ descripcion: "X", cantidad: 0, precio_unitario: 0, subtotal: 0, igv: 0, descuento: 0 }],
        subtotal: 0,
        igv: 0,
        total: 0,
      })
    );
    const item = (p.items as Record<string, unknown>[])[0];
    expect(Number.isFinite(item.valor_unitario as number)).toBe(true);
  });
});

describe("totalesCierran", () => {
  it("un comprobante coherente pasa", () => {
    expect(totalesCierran(comprobante())).toBeNull();
  });

  it("detecta que las líneas no suman el subtotal", () => {
    const c = comprobante({ subtotal: 200 });
    expect(totalesCierran(c)).toMatch(/no coincide con el subtotal/);
  });

  it("detecta que el subtotal más IGV no da el total", () => {
    const c = comprobante({ total: 999 });
    expect(totalesCierran(c)).toMatch(/no da el total/);
  });

  it("tolera un centavo por línea de redondeo", () => {
    // Cada línea se redondea sola; con tres líneas el arrastre puede
    // ser de tres centavos y eso no es un error.
    const c = comprobante({
      subtotal: 100.01,
      igv: 18,
      total: 118.01,
      lineas: [
        { descripcion: "A", cantidad: 1, precio_unitario: 39.33, subtotal: 33.34, igv: 6, descuento: 0 },
        { descripcion: "B", cantidad: 1, precio_unitario: 39.33, subtotal: 33.33, igv: 6, descuento: 0 },
        { descripcion: "C", cantidad: 1, precio_unitario: 39.33, subtotal: 33.33, igv: 6, descuento: 0 },
      ],
    });
    expect(totalesCierran(c)).toBeNull();
  });
});


describe("emitir — sin credenciales", () => {
  it("deja el comprobante pendiente en vez de perder la venta", async () => {
    // La venta ya ocurrió y la plata entró. Que falte configurar el
    // emisor es un problema de configuración, no de la venta.
    const { emitir } = await import("@/lib/facturacion/emisor");
    const r = await emitir(comprobante(), null);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.estado).toBe("pendiente");
      expect(r.error).toMatch(/emisor electrónico/);
    }
  });

  it("un comprobante descuadrado se rechaza antes de salir a la red", async () => {
    const { emitir } = await import("@/lib/facturacion/emisor");
    const r = await emitir(comprobante({ total: 999 }), {
      api_url: "https://ejemplo.invalido",
      api_token: "x",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.estado).toBe("rechazado");
  });
});
