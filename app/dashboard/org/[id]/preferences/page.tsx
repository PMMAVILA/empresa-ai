import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { savePreferences } from "./actions";
import { connectWhatsApp, disconnectWhatsApp } from "@/app/dashboard/integrations/actions";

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

  const [{ data: prefs }, { data: whatsapp }] = await Promise.all([
    supabase
      .from("user_preferences")
      .select("default_report_period, alert_expense_threshold")
      .eq("user_id", user.sub)
      .eq("organization_id", params.id)
      .maybeSingle(),
    // WhatsApp se conecta por usuario Y por organización — el mismo
    // alcance que user_preferences. Vivía en /dashboard/integrations,
    // que es de nivel de cuenta, y por eso ahí tenía que preguntar a
    // qué organización vincularlo; acá el contexto ya lo da la
    // pantalla y ese selector desaparece.
    supabase
      .from("whatsapp_connections")
      .select("wa_id")
      .eq("user_id", user.sub)
      .eq("organization_id", params.id)
      .maybeSingle(),
  ]);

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

      <Panel title="WhatsApp" icon="send">
        <div className="relative z-10 flex flex-col gap-3">
          <p className="row-s">
            Vinculá tu número para hablarle al asistente de {org.name} por WhatsApp, con
            las mismas herramientas que en la Consola. Requiere que tu número esté
            agregado como destinatario de prueba en la app de Meta mientras no esté
            verificada.
          </p>

          {whatsapp ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="row-t">Conectado</p>
                <p className="row-s">+{whatsapp.wa_id}</p>
              </div>
              <form action={disconnectWhatsApp.bind(null, params.id)}>
                <button type="submit" className="btn-hud">
                  Desconectar
                </button>
              </form>
            </div>
          ) : (
            <form action={connectWhatsApp} className="flex flex-col gap-2">
              {/* Sin selector de organización: la da la pantalla. */}
              <input type="hidden" name="organization_id" value={params.id} />
              <Field
                label="Tu número de WhatsApp"
                name="wa_id"
                required
                placeholder="51999999999"
                hint="Con código de país, sin el +."
              />
              <Field
                label="Phone Number ID"
                name="phone_number_id"
                required
                hint="Lo da el panel de Meta for Developers."
              />
              <button type="submit" className="btn-hud btn-hud-primary self-start">
                Vincular WhatsApp
              </button>
            </form>
          )}
        </div>
      </Panel>
    </OrgShell>
  );
}
