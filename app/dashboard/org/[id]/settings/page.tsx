import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { updateOrgPlan, deleteOrganization, setViewPermission, setUserViewOverride } from "./actions";
import { DeleteButton } from "@/components/DeleteButton";
import ViewPermissionsEditor from "@/components/ViewPermissionsEditor";
import UserViewOverridesEditor, { type OverrideMember } from "@/components/UserViewOverridesEditor";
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
    searchParams: Promise<{ error?: string; q?: string }>;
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

  // Control maestro — Parte C: excepciones por usuario. roleDenied
  // agrupa deniedRows por rol (para que el editor sepa qué hereda
  // cada quien); overrideMembers son los miembros que coinciden con
  // la búsqueda (?q=, resuelta acá mismo, sin JS — mismo patrón que
  // /documents), sin el owner (nunca admite excepciones).
  const q = (searchParams.q ?? "").trim().toLowerCase();
  let overrideMembers: OverrideMember[] = [];
  const roleDenied: Record<string, Set<string>> = {};
  const overrides = new Map<string, boolean>();

  if (isAdmin) {
    for (const d of deniedRows ?? []) {
      (roleDenied[d.role] ??= new Set()).add(d.view_key);
    }

    const { data: allMembers } = await supabase
      .from("organization_members")
      .select("user_id, role, agent_code, profiles(full_name, email)")
      .eq("organization_id", params.id)
      .neq("role", "owner");

    overrideMembers = (allMembers ?? [])
      .map((m: any) => ({
        user_id: m.user_id,
        role: m.role,
        agent_code: m.agent_code,
        full_name: m.profiles?.full_name ?? null,
        email: m.profiles?.email ?? null,
      }))
      .filter(
        (m) =>
          !q ||
          m.full_name?.toLowerCase().includes(q) ||
          m.email?.toLowerCase().includes(q) ||
          m.agent_code?.toLowerCase().includes(q)
      );

    const { data: overrideRows } = await supabase
      .from("org_view_user_overrides")
      .select("user_id, view_key, allowed")
      .eq("organization_id", params.id);
    for (const o of overrideRows ?? []) {
      overrides.set(`${o.user_id}:${o.view_key}`, o.allowed);
    }
  }

  const plan = (org?.plan as Plan) ?? "free";
  const limits = PLAN_LIMITS[plan];

  return (
    <OrgShell orgId={params.id} orgName={orgBase.name} section="settings" email={user.email} deniedViews={deniedViews}>
      <PageHead
        title="PLAN Y USO"
        description="Los límites son provisionales — se van a ajustar cuando se mida el costo real de IA/OCR/almacenamiento (Paso 28 de la hoja de ruta)."
      />
      <SettingsTabs orgId={params.id} active="plan" deniedViews={deniedViews} />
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

          {isAdmin && (
            <Panel title="Excepciones por usuario" icon="users">
              <p className="row-s relative z-10 mb-2">
                Buscá a una persona por nombre, email o código de agente y
                ajustale vistas sin tocar a nadie más de su rol.
              </p>
              <form method="get" className="relative z-10 mb-3 flex gap-2">
                <input
                  name="q"
                  defaultValue={searchParams.q ?? ""}
                  placeholder="Nombre, email o código (ej. SSI-001)"
                  className="min-h-[40px] flex-1 text-sm"
                />
                <button type="submit" className="btn-hud" style={{ minHeight: 40, padding: "0 14px" }}>
                  Buscar
                </button>
              </form>
              <UserViewOverridesEditor
                members={overrideMembers}
                roleDenied={roleDenied}
                overrides={overrides}
                action={setUserViewOverride.bind(null, params.id)}
              />
            </Panel>
          )}
        </div>
      </div>
    </OrgShell>
  );
}
