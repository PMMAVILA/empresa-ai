// Paso 23 (Freemium básico). Punto central de chequeo de cupo — se
// llama ANTES de consumir IA/OCR/storage, para no gastar la llamada
// real si de todos modos se va a rechazar. `incrementUsage` se llama
// DESPUÉS, solo si la operación tuvo éxito.
import type { SupabaseClient } from "@supabase/supabase-js";
import { PLAN_LIMITS, PLAN_LABELS, type Plan } from "./limits";

export type UsageKind = "ai_message" | "ocr_call" | "storage";

interface CheckResult {
  allowed: boolean;
  reason?: string;
}

const KIND_LABELS: Record<UsageKind, string> = {
  ai_message: "mensajes de IA",
  ocr_call: "extracciones OCR",
  storage: "almacenamiento",
};

function currentMonthStart(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

export async function checkUsageLimit(
  supabase: SupabaseClient,
  organizationId: string,
  kind: UsageKind,
  extraBytes = 0
): Promise<CheckResult> {
  const { data: org } = await supabase
    .from("organizations")
    .select("plan")
    .eq("id", organizationId)
    .single();

  const plan = (org?.plan as Plan) ?? "free";
  const limits = PLAN_LIMITS[plan];

  const { data: counter } = await supabase
    .from("usage_counters")
    .select("ai_messages, ocr_calls, storage_bytes")
    .eq("organization_id", organizationId)
    .eq("period_start", currentMonthStart())
    .maybeSingle();

  const used = {
    ai_message: counter?.ai_messages ?? 0,
    ocr_call: counter?.ocr_calls ?? 0,
    storage: counter?.storage_bytes ?? 0,
  };

  const limitByKind: Record<UsageKind, number> = {
    ai_message: limits.aiMessages,
    ocr_call: limits.ocrCalls,
    storage: limits.storageBytes,
  };

  const projected = kind === "storage" ? used.storage + extraBytes : used[kind] + 1;
  const limit = limitByKind[kind];

  if (projected > limit) {
    return {
      allowed: false,
      reason:
        `Llegaste al límite de ${KIND_LABELS[kind]} del plan ${PLAN_LABELS[plan]} ` +
        `este mes. Podés subir de plan desde Configuración para seguir usándolo.`,
    };
  }

  return { allowed: true };
}

// Best-effort: si falla el registro del contador, no se rompe la
// operación que ya se ejecutó con éxito — mismo criterio que
// embeddings/auditoría en pasos anteriores. Loguea y sigue.
export async function incrementUsage(
  supabase: SupabaseClient,
  organizationId: string,
  kind: UsageKind,
  amount = 1
): Promise<void> {
  const rpcKind = kind === "storage" ? "storage_bytes" : kind;
  const { error } = await supabase.rpc("increment_usage_counter", {
    org_id: organizationId,
    kind: rpcKind,
    amount,
  });
  if (error) {
    console.error("[freemium] no se pudo incrementar el contador de uso (best-effort):", error);
  }
}
