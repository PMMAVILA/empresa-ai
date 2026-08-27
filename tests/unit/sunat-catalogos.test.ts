// Día 1 del plan (docs/plan-facturacion-sunat.md): mapeo de catálogos
// SUNAT y coherencia de totales, antes de que exista el microservicio
// que realmente firma y envía. Lo que importa acá es que un
// comprobante mal armado se detecte localmente, no que SUNAT lo
// rechace después de gastar el intento.
import { describe, it, expect } from "vitest";
import {
  documentoValidoParaFactura,
  totalesCoherentes,
  CATALOGO_06_POR_DOC_TYPE,
  TIPO_AFECTACION_IGV,
  UNIDAD_MEDIDA,
  MOTIVO_NOTA_CREDITO,
  MOTIVO_NOTA_DEBITO,
} from "@/lib/sunat/catalogos";

describe("documentoValidoParaFactura", () => {
  it("acepta RUC", () => {
    expect(documentoValidoParaFactura("ruc")).toBe(true);
  });

  it("rechaza DNI y otros documentos para factura", () => {
    expect(documentoValidoParaFactura("dni")).toBe(false);
    expect(documentoValidoParaFactura("sin_documento")).toBe(false);
  });
});

describe("totalesCoherentes", () => {
  it("acepta un ítem simple con IGV 18%", () => {
    const items = [{ subtotal: 100, igv: 18, total: 118 }];
    expect(totalesCoherentes(items)).toBe(true);
  });

  it("acepta varios ítems que suman coherente", () => {
    const items = [
      { subtotal: 100, igv: 18, total: 118 },
      { subtotal: 50, igv: 9, total: 59 },
    ];
    expect(totalesCoherentes(items)).toBe(true);
  });

  it("tolera medio céntimo de redondeo", () => {
    const items = [{ subtotal: 33.33, igv: 6, total: 39.335 }];
    expect(totalesCoherentes(items)).toBe(true);
  });

  it("rechaza un total que no cuadra", () => {
    const items = [{ subtotal: 100, igv: 18, total: 150 }];
    expect(totalesCoherentes(items)).toBe(false);
  });
});

describe("catálogos", () => {
  it("mapea cada doc_type del esquema (customers.doc_type) a su código SUNAT (Cat. 06)", () => {
    expect(CATALOGO_06_POR_DOC_TYPE.dni).toBe("1");
    expect(CATALOGO_06_POR_DOC_TYPE.ruc).toBe("6");
    expect(CATALOGO_06_POR_DOC_TYPE.ce).toBe("4");
    expect(CATALOGO_06_POR_DOC_TYPE.pasaporte).toBe("7");
    expect(CATALOGO_06_POR_DOC_TYPE.sin_documento).toBe("0");
  });

  it("tiene entradas para los códigos que el esquema usa por defecto", () => {
    expect(TIPO_AFECTACION_IGV["10"]).toBeDefined(); // transaction_items default
    expect(UNIDAD_MEDIDA["NIU"]).toBeDefined(); // units default
  });

  it("tiene los motivos de nota más comunes (Día 5)", () => {
    expect(MOTIVO_NOTA_CREDITO["06"]).toBe("Devolución total");
    expect(MOTIVO_NOTA_DEBITO["01"]).toBe("Intereses por mora");
  });
});
