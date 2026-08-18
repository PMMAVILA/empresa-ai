import AdminShell from "@/components/AdminShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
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
    <AdminShell active="tasks">
      <PageHead
        title="TAREAS"
        description="Negocios nuevos esperando aprobación — sin aprobar, nadie puede usarlos."
      />
      <ErrorBanner message={searchParams.error} />

      <Panel title={`Pendientes (${(requests ?? []).length})`} icon="check">
        <div className="relative z-10 rows">
          {(requests ?? []).map((r: any) => (
            <div key={r.request_id} className="row flex-wrap gap-3">
              <div className="row-main">
                <div className="row-t">{r.org_name}</div>
                <div className="row-s">
                  {r.business_type ?? "sin rubro"} · pedido por{" "}
                  {r.requester_name || r.requester_email} ({r.requester_email}) ·{" "}
                  {new Date(r.created_at).toLocaleString("es-PE")}
                </div>
              </div>
              <div className="flex gap-2">
                <form action={approveRequest.bind(null, r.request_id)}>
                  <button type="submit" className="btn-hud btn-hud-primary" style={{ minHeight: 36, padding: "0 14px" }}>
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

          {(requests ?? []).length === 0 && <Empty>No hay nada pendiente por ahora.</Empty>}
        </div>
      </Panel>
    </AdminShell>
  );
}
