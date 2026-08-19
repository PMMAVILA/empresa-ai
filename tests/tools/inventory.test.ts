// Tier A (Paso 26) — "consultar inventario" (sección 40 de la spec).
import { describe, it, expect, afterEach } from "vitest";
import { createProduct } from "@/lib/ai/tools/products";
import { getInventoryStatus } from "@/lib/ai/tools/inventory";
import { getQaOrgContext, HAY_CREDENCIALES_QA } from "../helpers/qa-org";

describe.skipIf(!HAY_CREDENCIALES_QA)("get_inventory_status — consultar inventario", () => {
  const ctx = getQaOrgContext();
  let productId: string | null = null;

  afterEach(async () => {
    if (productId) {
      await ctx.supabase.from("inventory").delete().eq("product_id", productId);
      await ctx.supabase.from("products").delete().eq("id", productId);
      productId = null;
    }
  });

  it("devuelve el stock real de un producto recién creado", async () => {
    const productResult = await createProduct.execute(
      { name: `[QA] Producto ${crypto.randomUUID().slice(0, 8)}`, cost: 10, price: 15 },
      ctx
    );
    expect(productResult.success).toBe(true);
    productId = (productResult.data as { id: string }).id;

    const { error: invError } = await ctx.supabase
      .from("inventory")
      .insert({ organization_id: ctx.organizationId, product_id: productId, quantity: 42 });
    expect(invError).toBeNull();

    const start = performance.now();
    const result = await getInventoryStatus.execute({ product_id: productId }, ctx);
    console.log(`[tiempo] get_inventory_status: ${(performance.now() - start).toFixed(0)}ms`);

    expect(result.success).toBe(true);
    const rows = result.data as { quantity: number }[];
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].quantity)).toBe(42);
  });
});
