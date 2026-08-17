import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateOrgPlan, deleteOrganization } from "./actions";
import { DeleteButton } from "@/components/DeleteButton";
import { PLAN_LIMITS, PLAN_LABELS, type Plan } from "@/lib/freemium/limits";

function formatBytes(bytes: number): string {
  if (!isFinite(bytes)) return "∞";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UsageBar({ used, limit, label }: { used: number; limit: number; label: string }) {
  const pct = isFinite(limit) && limit > 0 ? Math.min((used / limit) * 100, 100) : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs text-gray-500">
        <span>{label}</span>
        <span>
          {isFinite(limit) ? `${used} / ${limit}` : `${used} (sin límite)`}
        </span>
      </div>
      <div className="h-2 w-full rounded bg-gray-200">
        <div
          className="h-2 rounded bg-black"
          style={{ width: `${isFinite(limit) ? pct : 4}%` }}
        />
      </div>
    </div>
  );
}

export default async function SettingsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  if (!user) {
    redirect("/auth/login");
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("id, name, plan")
    .eq("id", params.id)
    .single();

  if (!org) {
    redirect("/dashboard");
  }

  const { data: members } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", params.id)
    .eq("user_id", user.sub)
    .maybeSingle();

  const isAdmin = members?.role === "owner" || members?.role === "admin";

  const { count: memberCount } = await supabase
    .from("organization_members")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", params.id);

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    .toISOString()
    .slice(0, 10);

  const { data: usage } = await supabase
    .from("usage_counters")
    .select("ai_messages, ocr_calls, storage_bytes")
    .eq("organization_id", params.id)
    .eq("period_start", monthStart)
    .maybeSingle();

  const plan = (org.plan as Plan) ?? "free";
  const limits = PLAN_LIMITS[plan];

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Plan y uso</h1>
        <p className="text-xs text-gray-500">
          Los límites son provisionales — se van a ajustar cuando se mida el costo
          real de IA/OCR/almacenamiento (Paso 28 de la hoja de ruta).
        </p>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-md flex flex-col gap-4">
        <div className="border rounded-lg p-4 flex flex-col gap-1">
          <span className="text-xs text-gray-500">Plan actual</span>
          <span className="text-lg font-semibold">{PLAN_LABELS[plan]}</span>
        </div>

        <div className="border rounded-lg p-4 flex flex-col gap-3">
          <h2 className="text-xs text-gray-500 font-semibold">Uso de este mes</h2>
          <UsageBar used={usage?.ai_messages ?? 0} limit={limits.aiMessages} label="Mensajes de IA" />
          <UsageBar used={usage?.ocr_calls ?? 0} limit={limits.ocrCalls} label="Extracciones OCR" />
          <UsageBar
            used={usage?.storage_bytes ?? 0}
            limit={limits.storageBytes}
            label={`Almacenamiento (${formatBytes(usage?.storage_bytes ?? 0)} / ${formatBytes(limits.storageBytes)})`}
          />
          <UsageBar used={memberCount ?? 0} limit={limits.members} label="Miembros" />
        </div>

        {isAdmin ? (
          <form
            action={updateOrgPlan.bind(null, params.id)}
            className="border rounded-lg p-4 flex flex-col gap-2"
          >
            <label className="text-xs text-gray-500" htmlFor="plan">
              Cambiar plan (sin cobro real todavía — no hay pasarela de pago)
            </label>
            <select
              id="plan"
              name="plan"
              defaultValue={plan}
              className="border rounded px-3 py-2 text-sm"
            >
              {(Object.keys(PLAN_LABELS) as Plan[]).map((p) => (
                <option key={p} value={p}>
                  {PLAN_LABELS[p]}
                </option>
              ))}
            </select>
            <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm mt-2">
              Guardar plan
            </button>
          </form>
        ) : (
          <p className="text-xs text-gray-500 text-center">
            Solo owner/admin puede cambiar el plan de la organización.
          </p>
        )}

        {isAdmin && (
          <div className="border border-red-300 rounded-lg p-4 flex flex-col gap-2">
            <h2 className="text-xs text-red-600 font-semibold">Zona de peligro</h2>
            <p className="text-xs text-gray-500">
              Elimina la organización — no se pierde información (queda archivada,
              no borrada), pero deja de aparecer para todo el equipo. Solo un
              control maestro de la plataforma puede restaurarla.
            </p>
            <DeleteButton
              action={deleteOrganization.bind(null, params.id)}
              confirmText={`¿Eliminar "${org.name}"? Deja de aparecer para todo el equipo — no se pierde información, pero solo un control maestro de la plataforma puede restaurarla.`}
              label="Eliminar organización"
            />
          </div>
        )}
      </div>
    </main>
  );
}
