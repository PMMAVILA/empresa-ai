// Tier A (Paso 26) — "detectar duplicado" (sección 40 de la spec).
// No es una tool del catálogo del agente (vive en Server Actions,
// Paso 15) — se prueba la función real directamente.
import { describe, it, expect, afterEach } from "vitest";
import { createSupplier } from "@/lib/ai/tools/suppliers";
import { createTransaction } from "@/lib/ai/tools/transactions";
import { findDuplicateCandidateTransactions } from "@/lib/documents/duplicate-matching";
import { getQaOrgContext, HAY_CREDENCIALES_QA } from "../helpers/qa-org";

describe.skipIf(!HAY_CREDENCIALES_QA)("findDuplicateCandidateTransactions — detectar duplicado", () => {
  const ctx = getQaOrgContext();
  let supplierId: string | null = null;
  let transactionId: string | null = null;

  afterEach(async () => {
    if (transactionId) await ctx.supabase.from("transactions").delete().eq("id", transactionId);
    if (supplierId) await ctx.supabase.from("suppliers").delete().eq("id", supplierId);
    transactionId = null;
    supplierId = null;
  });

  it("encuentra un gasto ya registrado con mismo proveedor/monto/fecha cercana", async () => {
    const supplierResult = await createSupplier.execute(
      { name: `[QA] Proveedor ${crypto.randomUUID().slice(0, 8)}` },
      ctx
    );
    expect(supplierResult.success).toBe(true);
    supplierId = (supplierResult.data as { id: string }).id;

    const today = new Date().toISOString().slice(0, 10);
    const txResult = await createTransaction.execute(
      {
        type: "expense",
        supplier_id: supplierId,
        transaction_date: today,
        description: "[QA] gasto original",
        items: [{ description: "Compra de prueba", quantity: 1, unit_price: 100 }],
      },
      ctx
    );
    expect(txResult.success).toBe(true);
    transactionId = (txResult.data as { id: string }).id;

    const start = performance.now();
    const candidates = await findDuplicateCandidateTransactions(ctx.supabase, {
      organizationId: ctx.organizationId,
      supplierId,
      total: 100,
      transactionDate: today,
    });
    console.log(`[tiempo] findDuplicateCandidateTransactions: ${(performance.now() - start).toFixed(0)}ms`);

    expect(candidates.some((c) => c.id === transactionId)).toBe(true);
  });

  it("NO encuentra nada si el monto está fuera de tolerancia", async () => {
    const supplierResult = await createSupplier.execute(
      { name: `[QA] Proveedor ${crypto.randomUUID().slice(0, 8)}` },
      ctx
    );
    supplierId = (supplierResult.data as { id: string }).id;

    const today = new Date().toISOString().slice(0, 10);
    const txResult = await createTransaction.execute(
      {
        type: "expense",
        supplier_id: supplierId,
        transaction_date: today,
        description: "[QA] gasto original",
        items: [{ description: "Compra de prueba", quantity: 1, unit_price: 100 }],
      },
      ctx
    );
    transactionId = (txResult.data as { id: string }).id;

    const candidates = await findDuplicateCandidateTransactions(ctx.supabase, {
      organizationId: ctx.organizationId,
      supplierId: supplierId!,
      total: 200, // fuera de la tolerancia de ±0.01
      transactionDate: today,
    });

    expect(candidates).toHaveLength(0);
  });
});
