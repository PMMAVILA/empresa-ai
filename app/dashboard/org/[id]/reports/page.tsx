import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { generateReport, deleteReport } from "./actions";
import { DeleteButton } from "@/components/DeleteButton";

const PERIOD_LABELS: Record<string, string> = {
  daily: "Diario",
  weekly: "Semanal",
  monthly: "Mensual",
  quarterly: "Trimestral",
  annual: "Anual",
  custom: "Personalizado",
};

export default async function ReportsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "reports");

  const { data: reports } = await supabase
    .from("reports")
    .select("id, period_type, period_start, period_end, narrative, created_at")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="reports" email={user.email} deniedViews={deniedViews}>
      <PageHead title="REPORTES" description="Con narrativa, no solo tablas." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${reports?.length ?? 0} reportes`} icon="trend">
          {reports && reports.length > 0 ? (
            <div className="flex flex-col gap-3">
              {reports.map((r) => (
                <div key={r.id} className="row flex-col items-stretch !gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="row-main">
                      <div className="row-t">{PERIOD_LABELS[r.period_type] ?? r.period_type}</div>
                      <div className="row-s">
                        {r.period_start} a {r.period_end}
                      </div>
                    </div>
                    <DeleteButton
                      action={deleteReport.bind(null, params.id, r.id)}
                      confirmText="¿Eliminar este reporte? Esta acción no se puede deshacer."
                      compact
                    />
                  </div>
                  <p
                    className="relative z-10 whitespace-pre-wrap text-xs leading-relaxed"
                    style={{ color: "var(--ink-3)" }}
                  >
                    {r.narrative}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Todavía no generaste ningún reporte.</Empty>
          )}
        </Panel>

        <Panel title="Generar reporte nuevo" icon="trend">
          <form action={generateReport.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field
              label="Período"
              name="period_type"
              defaultValue="monthly"
              options={Object.entries(PERIOD_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <div className="flex gap-2">
              <Field label="Desde" name="custom_start" type="date" />
              <Field label="Hasta" name="custom_end" type="date" />
            </div>
            <p className="row-s">"Desde"/"Hasta" solo aplican si elegís Personalizado.</p>
            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Generar reporte
            </button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
