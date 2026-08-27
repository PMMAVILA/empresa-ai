// Día 3 del plan (docs/plan-facturacion-sunat.md): mapeo puro de una
// transacción de la base a un Comprobante, sin red ni Supabase — lo
// que sí toca red (DirectoProvider.emitir vía HTTP al microservicio)
// se prueba en el bloque de integración de abajo, salteado si no hay
// un microservicio real configurado (mismo patrón que
// tests/helpers/qa-org.ts para Supabase).
import { describe, it, expect } from "vitest";
import { transaccionAComprobante, type TransaccionFuente } from "@/lib/sunat/directo";

const transaccionBase = (over: Partial<TransaccionFuente> = {}): TransaccionFuente => ({
  tipo: "factura",
  serie: "F001",
  numero: "123",
  tipoOperacion: "0101",
  fechaEmision: "2026-08-25",
  moneda: "PEN",
  clienteTipoDocumento: "ruc",
  clienteNumeroDocumento: "20123456789",
  clienteDenominacion: "CLIENTE DE PRUEBA SAC",
  clienteDireccion: "Av. Cliente 456",
  subtotal: 100,
  totalIgv: 18,
  total: 118,
  codigoUnico: "tx-uuid-1",
  items: [
    {
      descripcion: "Producto de prueba",
      cantidad: 2,
      valorUnitario: 50,
      subtotal: 100,
      igv: 18,
      tipoAfectacionIgv: "10",
      unidadMedidaSunat: "NIU",
    },
  ],
  ...over,
});

describe("transaccionAComprobante", () => {
  it("mapea una factura válida completa", () => {
    const c = transaccionAComprobante(transaccionBase());
    expect(c.tipo).toBe("factura");
    expect(c.serie).toBe("F001");
    expect(c.numero).toBe(123);
    expect(c.clienteTipoDocumento).toBe("ruc");
    expect(c.total).toBe(118);
    expect(c.items).toHaveLength(1);
    expect(c.items[0].precioUnitario).toBe(59); // (100+18)/2
    expect(c.items[0].total).toBe(118);
  });

  it("mapea una boleta con DNI del cliente", () => {
    const c = transaccionAComprobante(
      transaccionBase({ tipo: "boleta", clienteTipoDocumento: "dni", clienteNumeroDocumento: "12345678" })
    );
    expect(c.tipo).toBe("boleta");
    expect(c.clienteTipoDocumento).toBe("dni");
  });

  it("rechaza una factura con cliente sin RUC", () => {
    expect(() =>
      transaccionAComprobante(transaccionBase({ clienteTipoDocumento: "dni", clienteNumeroDocumento: "12345678" }))
    ).toThrow(/RUC/);
  });

  it("rechaza un document_type que no es comprobante electrónico", () => {
    expect(() => transaccionAComprobante(transaccionBase({ tipo: "nota_venta" }))).toThrow(
      /no es un comprobante electrónico/
    );
  });

  it("rechaza sin serie/número asignados", () => {
    expect(() => transaccionAComprobante(transaccionBase({ serie: null }))).toThrow(/serie\/número/);
    expect(() => transaccionAComprobante(transaccionBase({ numero: null }))).toThrow(/serie\/número/);
  });

  it("rechaza sin datos del cliente", () => {
    expect(() => transaccionAComprobante(transaccionBase({ clienteTipoDocumento: null }))).toThrow(
      /tipo de documento del cliente/
    );
    expect(() => transaccionAComprobante(transaccionBase({ clienteDenominacion: null }))).toThrow(
      /razón social/
    );
  });

  it("rechaza sin ítems", () => {
    expect(() => transaccionAComprobante(transaccionBase({ items: [] }))).toThrow(/al menos un ítem/);
  });

  it("rechaza cuando la cabecera no cuadra con la suma de los ítems", () => {
    // Ítems válidos entre sí, pero la transacción dice un total
    // distinto — ej. un ítem que no se guardó o un total editado a
    // mano sin recalcular.
    expect(() => transaccionAComprobante(transaccionBase({ total: 500 }))).toThrow(
      /no cuadran con la suma de sus ítems/
    );
  });

  it("rechaza moneda no soportada", () => {
    expect(() => transaccionAComprobante(transaccionBase({ moneda: "EUR" }))).toThrow(/moneda/);
  });
});

// ── Integración real contra el microservicio ──────────────────────
// Salteado hasta que GREENTER_SERVICE_URL apunte a un deploy real
// (ver docs/plan-facturacion-sunat.md, Día 2 — el deploy quedó
// pendiente de que el usuario lo corra fuera de esta sesión).
const HAY_GREENTER = !!process.env.GREENTER_SERVICE_URL && !!process.env.GREENTER_SERVICE_TOKEN;

describe.skipIf(!HAY_GREENTER)("DirectoProvider — integración real (Tier A)", () => {
  it.todo("emite una factura de prueba contra SUNAT beta y obtiene un CDR aceptado");
  it.todo(
    "emite una boleta de prueba (Día 4) — queda 'pendiente' con ticket, y consultar() la deja 'aceptada'"
  );
  it.todo("emite una nota de crédito de prueba (Día 5) contra la factura del Día 2/3");
  it.todo(
    "anula() una boleta de prueba (Día 5) — queda 'pendiente' con ticket, y consultarAnulacion() la resuelve"
  );
});
