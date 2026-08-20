import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { savePreferences, disconnectTelegramDeOrg } from "./actions";
import { generateTelegramLink } from "@/app/dashboard/integrations/actions";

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
    searchParams: Promise<{ error?: string; telegram_code?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "preferences");

  const [{ data: prefs }, { data: telegram }] = await Promise.all([
    supabase
      .from("user_preferences")
      .select("default_report_period, alert_expense_threshold")
      .eq("user_id", user.sub)
      .eq("organization_id", params.id)
      .maybeSingle(),
    // Telegram se conecta por usuario Y por organización — el mismo
    // alcance que user_preferences. El panel vive también en
    // /dashboard/integrations, que es de nivel de cuenta y por eso
    // ahí tiene que preguntar a qué organización vincularlo; acá el
    // contexto ya lo da la pantalla y ese selector desaparece.
    supabase
      .from("telegram_connections")
      .select("chat_id")
      .eq("user_id", user.sub)
      .eq("organization_id", params.id)
      .maybeSingle(),
  ]);

  const telegramLink = searchParams.telegram_code
    ? `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${searchParams.telegram_code}`
    : null;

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

      <Panel title="Telegram" icon="send">
        <div className="relative z-10 flex flex-col gap-3">
          <p className="row-s">
            Hablale al asistente de {org.name} por Telegram, con las mismas
            herramientas que en la Consola.
          </p>

          {telegram ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="row-t">Conectado</p>
              <form action={disconnectTelegramDeOrg.bind(null, params.id)}>
                <button type="submit" className="btn-hud">
                  Desconectar
                </button>
              </form>
            </div>
          ) : telegramLink ? (
            <div className="flex flex-col gap-2">
              <a
                href={telegramLink}
                className="btn-hud btn-hud-primary self-start no-underline"
              >
                Abrir Telegram y conectar
              </a>
              <p className="row-s">
                El link vence en 15 minutos. Tocá &quot;Iniciar&quot; apenas se abra el
                chat.
              </p>
            </div>
          ) : (
            <form action={generateTelegramLink} className="flex flex-col gap-2">
              {/* Sin selector de organización: la da la pantalla. Y el
                  código vuelve acá en vez de mandarte a la pantalla de
                  nivel de cuenta. */}
              <input type="hidden" name="organization_id" value={params.id} />
              <input
                type="hidden"
                name="redirect_to"
                value={`/dashboard/org/${params.id}/preferences`}
              />
              <button type="submit" className="btn-hud btn-hud-primary self-start">
                Generar link de conexión
              </button>
            </form>
          )}
        </div>
      </Panel>
    </OrgShell>
  );
}
