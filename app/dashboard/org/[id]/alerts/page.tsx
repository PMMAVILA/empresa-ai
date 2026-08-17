import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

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
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Alertas</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <form action={generateAlertsNow.bind(null, params.id)}>
          <button type="submit" className="text-xs underline text-gray-500">
            Revisar alertas ahora
          </button>
        </form>

        <ul className="flex flex-col gap-2">
          {sorted.map((a) => (
            <li key={a.id} className="border rounded px-3 py-2 text-sm flex flex-col gap-1">
              <div className="flex justify-between items-start gap-2">
                <span className={`text-xs font-semibold ${priorityClass(a.priority)}`}>
                  {PRIORITY_LABELS[a.priority] ?? a.priority}
                </span>
                <form action={dismissAlert.bind(null, params.id, a.id)}>
                  <button type="submit" className="text-xs underline text-gray-500">
                    Descartar
                  </button>
                </form>
              </div>
              <p>{a.message}</p>
            </li>
          ))}
          {sorted.length === 0 && (
            <p className="text-sm text-gray-500 text-center">
              No hay alertas activas por ahora.
            </p>
          )}
        </ul>
      </div>
    </main>
  );
}
