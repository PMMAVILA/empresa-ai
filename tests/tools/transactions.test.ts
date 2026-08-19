// Tier A (Paso 26) — "registrar gasto" (sección 40 de la spec).
// Contra Supabase real, organización de QA dedicada. Cada test limpia
// lo que crea.
import { describe, it, expect, afterEach } from "vitest";
import { createTransaction } from "@/lib/ai/tools/transactions";
import { getQaOrgContext, HAY_CREDENCIALES_QA } from "../helpers/qa-org";

describe.skipIf(!HAY_CREDENCIALES_QA)("create_transaction — registrar gasto", () => {
  const ctx = getQaOrgContext();
  let createdId: string | null = null;

  afterEach(async () => {
    if (createdId) {
      await ctx.supabase.from("transactions").delete().eq("id", createdId);
      createdId = null;
    }
  });

  it("crea un egreso real y el total queda calculado por el RPC", async () => {
    const start = performance.now();

    const result = await createTransaction.execute(
      {
        type: "expense",
        transaction_date: new Date().toISOString().slice(0, 10),
        description: `[QA] insumos ${crypto.randomUUID().slice(0, 8)}`,
        items: [{ description: "Insumos de prueba", quantity: 2, unit_price: 25 }],
      },
      ctx
    );

    console.log(`[tiempo] create_transaction: ${(performance.now() - start).toFixed(0)}ms`);

    expect(result.success).toBe(true);
    const data = result.data as { id: string };
    createdId = data.id;

    const { data: row } = await ctx.supabase
      .from("transactions")
      .select("total, type, organization_id")
      .eq("id", data.id)
      .single();

    expect(row?.type).toBe("expense");
    expect(row?.organization_id).toBe(ctx.organizationId);
    expect(Number(row?.total)).toBe(50); // 2 * 25
  });
});
