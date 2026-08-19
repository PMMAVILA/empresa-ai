// Tier B (Paso 26, sección 40 "Evaluación del agente") — a diferencia
// de Tier A (tests/tools), esto llama al orquestador real
// (callOrchestrator) con el MISMO prompt/catálogo de herramientas que
// usa el chat en producción (buildOrchestratorSystem/ORG_TOOLS,
// exportados de app/api/org/[id]/chat/route.ts) y mide si elige la
// herramienta correcta ante una pregunta en español — no un test
// unitario clásico, es una evaluación: se documenta el resultado
// real, no se infla el porcentaje.
//
// Corré con `npm run test:agent` — NO con `npm test` (consume cuota
// real de los proveedores de IA en cada corrida).
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { callOrchestrator } from "@/lib/ai/providers";
import { buildOrchestratorSystem, ORG_TOOLS } from "../../app/api/org/[id]/chat/route";
import { createProduct } from "@/lib/ai/tools/products";
import { createSupplier } from "@/lib/ai/tools/suppliers";
import { createTask } from "@/lib/ai/tools/tasks";
import { getQaOrgContext, HAY_CREDENCIALES_QA } from "../helpers/qa-org";

const ctx = getQaOrgContext();

// Tier B además llama proveedores de IA reales: sin al menos uno
// configurado no hay nada que evaluar (ver lib/ai/providers.ts).
const HAY_PROVEEDOR_IA = [
  "GROQ_API_KEY",
  "GEMINI_API_KEY",
  "MISTRAL_API_KEY",
  "NVIDIA_API_KEY",
].some((k) => !!process.env[k]);
const SYSTEM = buildOrchestratorSystem("QA · Pruebas automatizadas", "");

let productId: string | null = null;
let supplierId: string | null = null;
let taskId: string | null = null;
const productName = `Silla ergonómica QA ${crypto.randomUUID().slice(0, 6)}`;
const supplierName = `Distribuidora QA ${crypto.randomUUID().slice(0, 6)}`;

beforeAll(async () => {
  const product = await createProduct.execute({ name: productName, cost: 100, price: 150 }, ctx);
  productId = (product.data as { id: string })?.id ?? null;
  if (productId) {
    await ctx.supabase.from("inventory").insert({
      organization_id: ctx.organizationId,
      product_id: productId,
      quantity: 7,
    });
  }

  const supplier = await createSupplier.execute({ name: supplierName }, ctx);
  supplierId = (supplier.data as { id: string })?.id ?? null;

  const task = await createTask.execute({ title: "[QA] Tarea existente para evaluación" }, ctx);
  taskId = (task.data as { id: string })?.id ?? null;
});

afterAll(async () => {
  if (taskId) await ctx.supabase.from("tasks").delete().eq("id", taskId);
  if (productId) {
    await ctx.supabase.from("inventory").delete().eq("product_id", productId);
    await ctx.supabase.from("products").delete().eq("id", productId);
  }
  if (supplierId) await ctx.supabase.from("suppliers").delete().eq("id", supplierId);
});

async function askOrchestrator(prompt: string) {
  const decision = await callOrchestrator(
    SYSTEM,
    [{ role: "user", content: prompt }],
    ORG_TOOLS,
    "required"
  );
  return decision.tool_calls?.[0];
}

// Casos de la sección 40 con tool 1:1 (ver README, tabla de mapeo).
describe.skipIf(!HAY_CREDENCIALES_QA || !HAY_PROVEEDOR_IA)("Evaluación del agente — elección de herramienta (Tier B)", () => {
  it("registrar gasto → create_transaction", async () => {
    const call = await askOrchestrator("Registrame un gasto de 50 soles en insumos de oficina, de hoy.");
    expect(call?.function.name).toBe("create_transaction");
  });

  it("consultar inventario → get_inventory_status", async () => {
    const call = await askOrchestrator(`¿Cuánto stock me queda de "${productName}"?`);
    expect(call?.function.name).toBe("get_inventory_status");
  });

  it("crear tarea → create_task", async () => {
    const call = await askOrchestrator("Creame una tarea para llamar al proveedor mañana.");
    expect(call?.function.name).toBe("create_task");
  });

  it("buscar tareas pendientes → find_tasks", async () => {
    const call = await askOrchestrator("¿Qué tareas tengo pendientes?");
    expect(call?.function.name).toBe("find_tasks");
  });

  it("buscar proveedor (no crear uno nuevo) → find_suppliers", async () => {
    const call = await askOrchestrator(`Buscame el proveedor "${supplierName}".`);
    expect(call?.function.name).toBe("find_suppliers");
    // Sin datos inventados: el nombre que busca tiene que salir del
    // pedido real, no uno inventado por el modelo.
    const args = JSON.parse(call?.function.arguments ?? "{}");
    expect(JSON.stringify(args)).toContain("Distribuidora QA");
  });

  it("crear reporte → create_report", async () => {
    const call = await askOrchestrator("Generame un reporte del día de hoy.");
    expect(call?.function.name).toBe("create_report");
  });
});
