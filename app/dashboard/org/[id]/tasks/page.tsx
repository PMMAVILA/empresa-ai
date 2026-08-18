import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createTask, advanceTaskStatus, deleteTask } from "./actions";
import { DeleteButton } from "@/components/DeleteButton";

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  done: "Hecha",
};

const STATUS_ORDER = ["pending", "in_progress", "done"];

const SOURCE_LABELS: Record<string, string> = {
  manual: "Manual",
  ai: "IA",
  alert: "Alerta",
};

const ADVANCE_LABEL: Record<string, string> = {
  pending: "Empezar",
  in_progress: "Marcar hecha",
};

export default async function TasksPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "tasks");

  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, description, status, priority, due_date, source, created_at")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="tasks" email={user.email} deniedViews={deniedViews}>
      <PageHead title="TAREAS" description="Manuales, de IA o disparadas por una alerta." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${(tasks ?? []).length} tareas`} icon="check">
          {(tasks ?? []).length > 0 ? (
            <div className="flex flex-col gap-4">
              {STATUS_ORDER.map((status) => {
                const group = (tasks ?? []).filter((t) => t.status === status);
                if (group.length === 0) return null;
                return (
                  <div key={status} className="relative z-10">
                    <p className="label">
                      {STATUS_LABELS[status]} ({group.length})
                    </p>
                    <div className="rows mt-1">
                      {group.map((t) => (
                        <div key={t.id} className="row">
                          <div className="row-main">
                            <div className="row-t">{t.title}</div>
                            <div className="row-s">
                              {t.description && <>{t.description} · </>}
                              Prioridad: {t.priority}
                              {t.due_date && <> · Vence: {t.due_date}</>}
                              {" · "}
                              {SOURCE_LABELS[t.source] ?? t.source}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {ADVANCE_LABEL[t.status] && (
                              <form action={advanceTaskStatus.bind(null, params.id, t.id, t.status)}>
                                <button type="submit" className="btn-hud">
                                  {ADVANCE_LABEL[t.status]}
                                </button>
                              </form>
                            )}
                            <DeleteButton
                              action={deleteTask.bind(null, params.id, t.id)}
                              confirmText="¿Eliminar esta tarea? Esta acción no se puede deshacer."
                              compact
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty>Todavía no hay tareas.</Empty>
          )}
        </Panel>

        <Panel title="Nueva tarea" icon="check">
          <form action={createTask.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Título" name="title" required placeholder="Título" />
            <Field label="Descripción" name="description" placeholder="Descripción (opcional)" />
            <Field
              label="Prioridad"
              name="priority"
              defaultValue="medium"
              options={[
                { value: "low", label: "Prioridad baja" },
                { value: "medium", label: "Prioridad media" },
                { value: "high", label: "Prioridad alta" },
              ]}
            />
            <Field label="Vence" name="due_date" type="date" />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Agregar tarea
            </button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
