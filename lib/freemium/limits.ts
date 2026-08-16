// Paso 23 (Freemium básico, sección 30 de la spec). La spec dice
// explícitamente: "los límites exactos deben definirse después de
// medir costos reales de IA, OCR, almacenamiento y uso" (Paso 28,
// pendiente). Estos números son PROVISIONALES — pensados para que el
// plan FREE sea "realmente útil" (palabras de la spec) sin regalar
// costo ilimitado de IA/OCR/storage. Un solo lugar para ajustarlos.
//
// Espejo en SQL (solo el límite de miembros, porque add_organization_member
// necesita chequearlo dentro de la misma transacción): ver
// supabase/migrations/0021_freemium.sql. Si se ajusta `members` acá,
// hay que tocar también esa función.
export type Plan = "free" | "pro" | "business";

export interface PlanLimits {
  members: number;
  storageBytes: number;
  aiMessages: number;
  ocrCalls: number;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    members: 3,
    storageBytes: 50 * 1024 * 1024, // 50 MB
    aiMessages: 50, // por mes
    ocrCalls: 20, // por mes
  },
  pro: {
    members: 10,
    storageBytes: 1024 * 1024 * 1024, // 1 GB
    aiMessages: 1000,
    ocrCalls: 500,
  },
  business: {
    members: Infinity,
    storageBytes: Infinity,
    aiMessages: Infinity,
    ocrCalls: Infinity,
  },
};

export const PLAN_LABELS: Record<Plan, string> = {
  free: "Free",
  pro: "Pro",
  business: "Business",
};
