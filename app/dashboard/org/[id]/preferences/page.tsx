import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { savePreferences } from "./actions";

const PERIOD_LABELS: Record<string, string> = {
  daily: "Diario",
  weekly: "Semanal",
  monthly: "Mensual",
  quarterly: "Trimestral",
  annual: "Anual",
  custom: "Personalizado",
};

export default async function PreferencesPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "preferences");

  const { data: prefs } = await supabase
    .from("user_preferences")
    .select("default_report_period, alert_expense_threshold")
    .eq("user_id", user.sub)
    .eq("organization_id", params.id)
    .maybeSingle();

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="preferences" email={user.email} deniedViews={deniedViews}>
      <PageHead
        title="PREFERENCIAS"
        description="Son solo tuyas — otros miembros de la organización no las ven ni las comparten."
      />
      <SettingsTabs orgId={params.id} active="preferences" deniedViews={deniedViews} />
      <ErrorBanner message={searchParams.error} />

      <Panel title="Tus preferencias" icon="cog">
        <form
          action={savePreferences.bind(null, params.id)}
          className="relative z-10 flex flex-col gap-3"
        >
          <Field
            label="Período preferido para reportes"
            name="default_report_period"
            defaultValue={prefs?.default_report_period ?? ""}
            options={[
              { value: "", label: "-- sin preferencia --" },
              ...Object.entries(PERIOD_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <Field
            label="Avisame de gastos mayores a (S/)"
            name="alert_expense_threshold"
            type="number"
            step="0.01"
            placeholder="Ej. 500"
            defaultValue={prefs?.alert_expense_threshold ?? ""}
          />
          <button type="submit" className="btn-hud btn-hud-primary mt-1">
            Guardar preferencias
          </button>
        </form>
      </Panel>
    </OrgShell>
  );
}
