import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;
  if (!user) {
    redirect("/auth/login");
  }

  const { data: prefs } = await supabase
    .from("user_preferences")
    .select("default_report_period, alert_expense_threshold")
    .eq("user_id", user.sub)
    .eq("organization_id", params.id)
    .maybeSingle();

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Mis preferencias</h1>
        <p className="text-xs text-gray-500">
          Son solo tuyas — otros miembros de la organización no las ven ni las comparten.
        </p>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <form
        action={savePreferences.bind(null, params.id)}
        className="w-full max-w-md flex flex-col gap-2"
      >
        <label className="text-xs text-gray-500" htmlFor="default_report_period">
          Período preferido para reportes
        </label>
        <select
          id="default_report_period"
          name="default_report_period"
          defaultValue={prefs?.default_report_period ?? ""}
          className="border rounded px-3 py-2 text-sm"
        >
          <option value="">-- sin preferencia --</option>
          {Object.entries(PERIOD_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>

        <label className="text-xs text-gray-500" htmlFor="alert_expense_threshold">
          Avisame de gastos mayores a (S/)
        </label>
        <input
          id="alert_expense_threshold"
          name="alert_expense_threshold"
          type="number"
          step="0.01"
          placeholder="Ej. 500"
          defaultValue={prefs?.alert_expense_threshold ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />

        <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm mt-2">
          Guardar preferencias
        </button>
      </form>
    </main>
  );
}
