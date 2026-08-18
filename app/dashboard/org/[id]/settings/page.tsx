import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { updateOrgPlan, deleteOrganization, setViewPermission } from "./actions";
import { DeleteButton } from "@/components/DeleteButton";
import ViewPermissionsEditor from "@/components/ViewPermissionsEditor";
import { PLAN_LIMITS, PLAN_LABELS, type Plan } from "@/lib/freemium/limits";

function formatBytes(bytes: number): string {
  if (!isFinite(bytes)) return "∞";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UsageBar({ used, limit, label }: { used: number; limit: number; label: string }) {
  const pct = isFinite(limit) && limit > 0 ? Math.min((used / limit) * 100, 100) : 0;
  return (
    <div className="relative z-10 flex flex-col gap-1">
      <div className="row-s flex justify-between">
        <span>{label}</span>
        <span>{isFinite(limit) ? `${used} / ${limit}` : `${used} (sin límite)`}</span>
      </div>
      <div className="bar">
        <i style={{ width: `${isFinite(limit) ? pct : 4}%` }} />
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
  const { supabase, user, org: orgBase, deniedViews } = await requireOrgView(params.id, "settings");

  // requireOrg solo trae id/name — el plan es propio de esta pantalla.
  const { data: org } = await supabase
    .from("organizations")
    .select("id, name, plan")
    .eq("id", params.id)
    .single();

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

  const { data: deniedRows } = isAdmin
    ? await supabase
        .from("org_view_permissions")
        .select("role, view_key")
        .eq("organization_id", params.id)
    : { data: [] as { role: string; view_key: string }[] };
  const denied = new Set((deniedRows ?? []).map((d) => `${d.role}:${d.view_key}`));

  const plan = (org?.plan as Plan) ?? "free";
  const limits = PLAN_LIMITS[plan];

  return (
    <OrgShell orgId={params.id} orgName={orgBase.name} section="settings" email={user.email} deniedViews={deniedViews}>
      <PageHead
        title="PLAN Y USO"
        description="Los límites son provisionales — se van a ajustar cuando se mida el costo real de IA/OCR/almacenamiento (Paso 28 de la hoja de ruta)."
      />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Panel title="Plan actual" icon="layout">
            <p className="kpi relative z-10 mt-1">{PLAN_LABELS[plan]}</p>
          </Panel>

          <Panel title="Uso de este mes" icon="layout">
            <div className="relative z-10 flex flex-col gap-3">
              <UsageBar used={usage?.ai_messages ?? 0} limit={limits.aiMessages} label="Mensajes de IA" />
              <UsageBar used={usage?.ocr_calls ?? 0} limit={limits.ocrCalls} label="Extracciones OCR" />
              <UsageBar
                used={usage?.storage_bytes ?? 0}
                limit={limits.storageBytes}
                label={`Almacenamiento (${formatBytes(usage?.storage_bytes ?? 0)} / ${formatBytes(limits.storageBytes)})`}
              />
              <UsageBar used={memberCount ?? 0} limit={limits.members} label="Miembros" />
            </div>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          {isAdmin ? (
            <Panel title="Cambiar plan" icon="layout">
              <form
                action={updateOrgPlan.bind(null, params.id)}
                className="relative z-10 flex flex-col gap-3"
              >
                <Field
                  label="Plan (sin cobro real todavía — no hay pasarela de pago)"
                  name="plan"
                  defaultValue={plan}
                  options={(Object.keys(PLAN_LABELS) as Plan[]).map((p) => ({
                    value: p,
                    label: PLAN_LABELS[p],
                  }))}
                />
                <button type="submit" className="btn-hud btn-hud-primary mt-1">
                  Guardar plan
                </button>
              </form>
            </Panel>
          ) : (
            <p className="relative z-10 py-3 text-sm" style={{ color: "var(--ink-3)" }}>
              Solo owner/admin puede cambiar el plan de la organización.
            </p>
          )}

          {isAdmin && org && (
            <Panel title="Zona de peligro" icon="alert">
              <div className="relative z-10 flex flex-col gap-2">
                <p className="row-s">
                  Elimina la organización — no se pierde información (queda
                  archivada, no borrada), pero deja de aparecer para todo el
                  equipo. Solo un control maestro de la plataforma puede
                  restaurarla.
                </p>
                <DeleteButton
                  action={deleteOrganization.bind(null, params.id)}
                  confirmText={`¿Eliminar "${org.name}"? Deja de aparecer para todo el equipo — no se pierde información, pero solo un control maestro de la plataforma puede restaurarla.`}
                  label="Eliminar organización"
                />
              </div>
            </Panel>
          )}

          {isAdmin && (
            <Panel title="Vistas aprobadas por rol" icon="layout">
              <p className="row-s mb-2">
                Tildado = puede ver esa sección. El owner siempre ve todo.
              </p>
              <ViewPermissionsEditor
                denied={denied}
                action={setViewPermission.bind(null, params.id)}
              />
            </Panel>
          )}
        </div>
      </div>
    </OrgShell>
  );
}
