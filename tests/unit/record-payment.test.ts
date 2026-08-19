// record_payment sin tocar la base.
//
// Es la herramienta que cierra el circuito del dinero, y su parte
// delicada es aritmética: calcular el saldo pendiente y rechazar un
// pago que lo supere. Un sobrepago deja el movimiento en saldo
// negativo, que los widgets del Núcleo pintan como "saldado" — o sea
// que un error de dictado se convierte en una cuenta que se da por
// cobrada sin haberse cobrado.
import { describe, it, expect } from "vitest";
import { recordPayment } from "@/lib/ai/tools/payments";
import type { AgentContext } from "@/lib/ai/tools/types";

interface Movimiento {
  id: string;
  total: number;
  type: "income" | "expense";
  payments: { amount: number }[];
}

/**
 * Cliente falso con lo justo que toca la herramienta: leer el
 * movimiento (con sus pagos) e insertar el pago nuevo. Guarda lo
 * insertado para poder afirmar sobre ello.
 */
function contextoFalso(mov: Movimiento | null, rol = "owner") {
  const insertados: Record<string, unknown>[] = [];

  const from = (tabla: string): any => {
    if (tabla === "organization_members") {
      const res = Promise.resolve({ data: rol ? { role: rol } : null, error: null });
      const self: any = { select: () => self, eq: () => self, single: () => res };
      return self;
    }
    if (tabla === "transactions") {
      const res = Promise.resolve({ data: mov, error: null });
      const self: any = { select: () => self, eq: () => self, maybeSingle: () => res };
      return self;
    }
    if (tabla === "payments") {
      const self: any = {
        insert: (fila: Record<string, unknown>) => {
          insertados.push(fila);
          return self;
        },
        select: () => self,
        single: () =>
          Promise.resolve({ data: { id: "pago-1", ...insertados.at(-1) }, error: null }),
      };
      return self;
    }
    throw new Error(`tabla inesperada: ${tabla}`);
  };

  const context = {
    supabase: { from } as unknown as AgentContext["supabase"],
    organizationId: "org-1",
    userId: "user-1",
  } as AgentContext;

  return { context, insertados };
}

const movimiento = (total: number, pagos: number[]): Movimiento => ({
  id: "tx-1",
  total,
  type: "income",
  payments: pagos.map((amount) => ({ amount })),
});

describe("record_payment", () => {
  it("registra un pago parcial y devuelve el saldo que queda", async () => {
    const { context, insertados } = contextoFalso(movimiento(500, []));
    const r: any = await recordPayment.execute(
      { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 200 },
      context
    );
    expect(r.success).toBe(true);
    expect(r.data.saldo_restante).toBe(300);
    expect(r.data.queda_saldado).toBe(false);
    expect(insertados[0].amount).toBe(200);
    expect(insertados[0].organization_id).toBe("org-1");
  });

  it("cuenta los pagos anteriores al calcular el saldo", async () => {
    const { context } = contextoFalso(movimiento(500, [150, 100]));
    const r: any = await recordPayment.execute(
      { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 250 },
      context
    );
    expect(r.success).toBe(true);
    expect(r.data.queda_saldado).toBe(true);
    expect(r.data.saldo_restante).toBe(0);
  });

  it("rechaza un pago mayor al saldo y dice cuánto falta de verdad", async () => {
    const { context, insertados } = contextoFalso(movimiento(500, [400]));
    const r: any = await recordPayment.execute(
      { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 300 },
      context
    );
    expect(r.success).toBe(false);
    expect(r.error).toContain("100.00");
    // Lo importante: no escribió nada.
    expect(insertados).toHaveLength(0);
  });

  it("avisa distinto cuando ya está saldado", async () => {
    const { context } = contextoFalso(movimiento(500, [500]));
    const r: any = await recordPayment.execute(
      { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 10 },
      context
    );
    expect(r.success).toBe(false);
    expect(r.error).toContain("saldado");
  });

  it("tolera el redondeo de céntimos al saldar", async () => {
    // 52.45 + 47.55 = 100.00 en decimal, pero no exactamente en coma
    // flotante: sin la tolerancia de 0,01 esto se rechazaría.
    const { context } = contextoFalso(movimiento(100, [52.45]));
    const r: any = await recordPayment.execute(
      { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 47.55 },
      context
    );
    expect(r.success).toBe(true);
    expect(r.data.queda_saldado).toBe(true);
  });

  it("no inventa un movimiento que no existe en el negocio", async () => {
    const { context, insertados } = contextoFalso(null);
    const r: any = await recordPayment.execute(
      { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 50 },
      context
    );
    expect(r.success).toBe(false);
    expect(r.error).toContain("No encontré");
    expect(insertados).toHaveLength(0);
  });

  it("no deja pagar a quien sólo puede mirar", async () => {
    const { context, insertados } = contextoFalso(movimiento(500, []), "viewer");
    await expect(
      recordPayment.execute(
        { transaction_id: "11111111-1111-4111-8111-111111111111", amount: 50 },
        context
      )
    ).rejects.toThrow(/No autorizado/);
    expect(insertados).toHaveLength(0);
  });
});
