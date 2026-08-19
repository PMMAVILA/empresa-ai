// Puerta de cupo del plan (Paso 23). Es lo único que separa un plan
// Free de gastar IA/OCR sin techo, y la comparación es un `>` contra
// el uso proyectado — exactamente donde vive un off-by-one. No toca la
// base: se le pasa un cliente falso con las respuestas ya puestas.
import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkUsageLimit } from "@/lib/freemium/check";
import { PLAN_LIMITS } from "@/lib/freemium/limits";

/**
 * Cliente falso que responde lo mismo sin importar los filtros: sólo
 * interesa qué fila devuelve cada tabla, no cómo se llega a ella.
 */
function fakeSupabase(porTabla: Record<string, unknown>) {
  const cadena = (tabla: string) => {
    const resultado = Promise.resolve({ data: porTabla[tabla] ?? null, error: null });
    const self: any = {
      select: () => self,
      eq: () => self,
      single: () => resultado,
      maybeSingle: () => resultado,
    };
    return self;
  };
  return { from: (tabla: string) => cadena(tabla) } as unknown as SupabaseClient;
}

const conUso = (plan: string, uso: Record<string, number> | null) =>
  fakeSupabase({ organizations: { plan }, usage_counters: uso });

describe("checkUsageLimit", () => {
  it("deja pasar el último mensaje incluido en el plan", async () => {
    // Free permite 50: con 49 consumidos, el proyectado es 50 — igual
    // al límite, así que todavía entra.
    const r = await checkUsageLimit(
      conUso("free", { ai_messages: PLAN_LIMITS.free.aiMessages - 1 }),
      "org",
      "ai_message"
    );
    expect(r.allowed).toBe(true);
  });

  it("corta el primero que se pasa del plan", async () => {
    const r = await checkUsageLimit(
      conUso("free", { ai_messages: PLAN_LIMITS.free.aiMessages }),
      "org",
      "ai_message"
    );
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain("Free");
    expect(r.reason).toContain("mensajes de IA");
  });

  it("trata la ausencia de contador como cero uso", async () => {
    const r = await checkUsageLimit(conUso("free", null), "org", "ocr_call");
    expect(r.allowed).toBe(true);
  });

  it("cuenta cada tipo de uso por separado", async () => {
    // OCR agotado no debería bloquear un mensaje de IA.
    const cliente = conUso("free", {
      ocr_calls: PLAN_LIMITS.free.ocrCalls,
      ai_messages: 0,
    });
    expect((await checkUsageLimit(cliente, "org", "ocr_call")).allowed).toBe(false);
    expect((await checkUsageLimit(cliente, "org", "ai_message")).allowed).toBe(true);
  });

  it("suma el tamaño del archivo al medir almacenamiento", async () => {
    const casi = PLAN_LIMITS.free.storageBytes - 1024;
    const cliente = conUso("free", { storage_bytes: casi });
    expect((await checkUsageLimit(cliente, "org", "storage", 512)).allowed).toBe(true);
    expect((await checkUsageLimit(cliente, "org", "storage", 4096)).allowed).toBe(false);
  });

  it("no le pone techo al plan Business", async () => {
    const r = await checkUsageLimit(
      conUso("business", { ai_messages: 10_000_000 }),
      "org",
      "ai_message"
    );
    expect(r.allowed).toBe(true);
  });

  it("asume Free cuando la organización no declara plan", async () => {
    // Si el plan viniera vacío y se asumiera ilimitado, el cupo no
    // serviría para nada — tiene que fallar hacia el plan más chico.
    const r = await checkUsageLimit(
      fakeSupabase({
        organizations: null,
        usage_counters: { ai_messages: PLAN_LIMITS.free.aiMessages },
      }),
      "org",
      "ai_message"
    );
    expect(r.allowed).toBe(false);
  });
});
