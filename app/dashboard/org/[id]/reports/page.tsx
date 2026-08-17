import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: reports } = await supabase
    .from("reports")
    .select("id, period_type, period_start, period_end, narrative, created_at")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Reportes</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <form
          action={generateReport.bind(null, params.id)}
          className="flex flex-col gap-2 border rounded p-3"
        >
          <label className="text-xs text-gray-500" htmlFor="period_type">
            Generar reporte nuevo
          </label>
          <select
            id="period_type"
            name="period_type"
            defaultValue="monthly"
            className="border rounded px-3 py-2 text-sm"
          >
            <option value="daily">Diario</option>
            <option value="weekly">Semanal</option>
            <option value="monthly">Mensual</option>
            <option value="quarterly">Trimestral</option>
            <option value="annual">Anual</option>
            <option value="custom">Personalizado</option>
          </select>
          <div className="flex gap-1">
            <input
              type="date"
              name="custom_start"
              placeholder="Desde"
              className="border rounded px-2 py-1 text-xs flex-1"
            />
            <input
              type="date"
              name="custom_end"
              placeholder="Hasta"
              className="border rounded px-2 py-1 text-xs flex-1"
            />
          </div>
          <p className="text-[11px] text-gray-500">
            "Desde"/"Hasta" solo aplican si elegís Personalizado.
          </p>
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Generar reporte
          </button>
        </form>

        <ul className="flex flex-col gap-3">
          {reports?.map((r) => (
            <li key={r.id} className="border rounded p-3 text-sm flex flex-col gap-2">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <p className="font-medium">{PERIOD_LABELS[r.period_type] ?? r.period_type}</p>
                  <p className="text-xs text-gray-500">
                    {r.period_start} a {r.period_end}
                  </p>
                </div>
                <DeleteButton
                  action={deleteReport.bind(null, params.id, r.id)}
                  confirmText="¿Eliminar este reporte? Esta acción no se puede deshacer."
                />
              </div>
              <p className="whitespace-pre-wrap text-gray-500 text-xs leading-relaxed">
                {r.narrative}
              </p>
            </li>
          ))}
          {reports?.length === 0 && (
            <p className="text-sm text-gray-500 text-center">Todavía no generaste ningún reporte.</p>
          )}
        </ul>
      </div>
    </main>
  );
}
