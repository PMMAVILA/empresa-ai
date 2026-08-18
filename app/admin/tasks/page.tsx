import AdminNav from "@/components/AdminNav";
import { DeleteButton } from "@/components/DeleteButton";
import { requirePlatformAdmin } from "@/lib/admin";
import { approveRequest, rejectRequest } from "./actions";

// Cola de "tareas de control maestro" — por ahora la única fuente son
// las solicitudes de owner pendientes (control maestro, Parte B),
// pensada para poder sumar otros tipos de tarea después sin romper
// nada (ver list_pending_owner_requests).
export default async function AdminTasksPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  const { data: requests } = await supabase.rpc("list_pending_owner_requests");

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-3xl flex flex-col gap-1 text-center">
        <h1 className="text-xl font-semibold">Tareas de control maestro</h1>
        <p className="text-xs text-gray-500">
          Negocios nuevos esperando aprobación — sin aprobar, nadie puede usarlos.
        </p>
      </div>

      <AdminNav active="tasks" />

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-3xl text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-3xl flex flex-col gap-2">
        {(requests ?? []).map((r: any) => (
          <div
            key={r.request_id}
            className="border rounded-lg p-4 flex flex-wrap items-center gap-3 justify-between"
          >
            <div className="flex flex-col">
              <span className="text-sm font-semibold">{r.org_name}</span>
              <span className="text-xs text-gray-500">
                {r.business_type ?? "sin rubro"} · pedido por{" "}
                {r.requester_name || r.requester_email} ({r.requester_email}) ·{" "}
                {new Date(r.created_at).toLocaleString("es-PE")}
              </span>
            </div>
            <div className="flex gap-2">
              <form action={approveRequest.bind(null, r.request_id)}>
                <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
                  Aprobar
                </button>
              </form>
              <DeleteButton
                action={rejectRequest.bind(null, r.request_id)}
                confirmText={`¿Rechazar "${r.org_name}"? Queda archivada (no se pierde información) — se puede restaurar desde Organizaciones si fue un error.`}
                label="Rechazar"
              />
            </div>
          </div>
        ))}

        {(requests ?? []).length === 0 && (
          <p className="text-xs text-gray-500 text-center">No hay nada pendiente por ahora.</p>
        )}
      </div>
    </main>
  );
}
