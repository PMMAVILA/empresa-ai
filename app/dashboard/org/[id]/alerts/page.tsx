import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { generateFinancialAlerts } from "@/lib/alerts/generate";
import { generateAlertsNow, dismissAlert } from "./actions";

const PRIORITY_RANK: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
  info: 0,
};

const PRIORITY_LABELS: Record<string, string> = {
  critical: "Crítica",
  high: "Alta",
  medium: "Media",
  low: "Baja",
  info: "Info",
};

function priorityClass(priority: string): string {
  if (priority === "critical" || priority === "high") return "text-red-600";
  if (priority === "medium") return "text-core-amber";
  return "text-gray-500";
}

export default async function AlertsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "alerts");

  // Solo lectura desde acá (no escribe directo — generateFinancialAlerts
  // hace su propia sincronización idempotente), pero se llama al
  // entrar para que la lista esté siempre al día sin que el usuario
  // tenga que acordarse de tocar el botón.
  await generateFinancialAlerts(supabase, params.id);

  const { data: alerts } = await supabase
    .from("alerts")
    .select("id, type, priority, message, created_at")
    .eq("organization_id", params.id)
    .is("dismissed_at", null);

  const sorted = (alerts ?? []).slice().sort((a, b) => {
    const rankDiff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
    if (rankDiff !== 0) return rankDiff;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="alerts" email={user.email} deniedViews={deniedViews}>
      <PageHead title="ALERTAS" description="Contextuales, priorizadas — sin ruido." />
      <ErrorBanner message={searchParams.error} />

      <Panel
        title={`${sorted.length} activa${sorted.length === 1 ? "" : "s"}`}
        icon="alert"
        action={
          <form action={generateAlertsNow.bind(null, params.id)}>
            <button type="submit" className="row-v cool">
              Revisar ahora
            </button>
          </form>
        }
      >
        {sorted.length > 0 ? (
          <div className="rows">
            {sorted.map((a) => (
              <div key={a.id} className="row">
                <div className="row-main">
                  <div className={`row-s font-semibold ${priorityClass(a.priority)}`}>
                    {PRIORITY_LABELS[a.priority] ?? a.priority}
                  </div>
                  <div className="row-t">{a.message}</div>
                </div>
                <form action={dismissAlert.bind(null, params.id, a.id)}>
                  <button type="submit" className="row-v">
                    Descartar
                  </button>
                </form>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No hay alertas activas por ahora.</Empty>
        )}
      </Panel>
    </OrgShell>
  );
}
