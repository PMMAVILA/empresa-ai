import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createTask, advanceTaskStatus } from "./actions";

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

const PRIORIDAD: Record<string, string> = { low: "baja", medium: "media", high: "alta" };

type Perfil = { full_name: string | null; email: string | null };

const nombreDe = (p: Perfil[] | Perfil | null | undefined): string | null => {
  const perfil = Array.isArray(p) ? p[0] : p;
  return perfil?.full_name || perfil?.email || null;
};

export default async function TasksPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; mias?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "tasks");

  const soloMias = searchParams.mias === "1";

  let consulta = supabase
    .from("tasks")
    .select(
      "id, title, description, status, priority, due_date, source, created_at, assigned_to, profiles:assigned_to(full_name, email)"
    )
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  if (soloMias) consulta = consulta.eq("assigned_to", user.sub);

  const [{ data: tasks }, { data: miembros }] = await Promise.all([
    consulta,
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name, email)")
      .eq("organization_id", params.id),
  ]);

  const opcionesMiembros = [
    { value: "", label: "Sin asignar" },
    ...((miembros ?? []) as { user_id: string; profiles: Perfil[] | Perfil | null }[]).map((m) => ({
      value: m.user_id,
      label: nombreDe(m.profiles) ?? m.user_id.slice(0, 8),
    })),
  ];

  const lista = (tasks ?? []) as Array<{
    id: string;
    title: string;
    description: string | null;
    status: string;
    priority: string;
    due_date: string | null;
    source: string;
    assigned_to: string | null;
    profiles: Perfil[] | Perfil | null;
  }>;

  const hoy = new Date().toISOString().slice(0, 10);

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="tasks"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="TAREAS"
        description="Cada tarea tiene un dueño y deja rastro: quién la tomó, cuándo arrancó y qué fue pasando. Entrá a una para comentar o cambiar el responsable."
      />
      <ErrorBanner message={searchParams.error} />

      <div className="tabs relative z-10 mb-4">
        <Link
          href={`/dashboard/org/${params.id}/tasks`}
          className="tab no-underline"
          aria-current={soloMias ? undefined : "page"}
        >
          Todas
        </Link>
        <Link
          href={`/dashboard/org/${params.id}/tasks?mias=1`}
          className="tab no-underline"
          aria-current={soloMias ? "page" : undefined}
        >
          Mías
        </Link>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${lista.length} tareas`} icon="check">
          {lista.length > 0 ? (
            <div className="flex flex-col gap-4">
              {STATUS_ORDER.map((status) => {
                const grupo = lista.filter((t) => t.status === status);
                if (grupo.length === 0) return null;
                return (
                  <div key={status} className="relative z-10">
                    <p className="label">
                      {STATUS_LABELS[status]} ({grupo.length})
                    </p>
                    <div className="rows mt-1">
                      {grupo.map((t) => {
                        const vencida = t.status !== "done" && t.due_date && t.due_date < hoy;
                        const responsable = nombreDe(t.profiles);
                        return (
                          <div key={t.id} className="row">
                            <div className="row-main">
                              <Link
                                href={`/dashboard/org/${params.id}/tasks/${t.id}`}
                                className="row-t no-underline"
                              >
                                {t.title}
                              </Link>
                              <div className="row-s">
                                {responsable ? `Asignada a ${responsable}` : "Sin asignar"}
                                {" · prioridad "}
                                {PRIORIDAD[t.priority] ?? t.priority}
                                {t.due_date && (
                                  <span style={vencida ? { color: "var(--spark)" } : undefined}>
                                    {" · "}
                                    {vencida ? "venció el " : "vence el "}
                                    {t.due_date}
                                  </span>
                                )}
                                {" · "}
                                {SOURCE_LABELS[t.source] ?? t.source}
                              </div>
                            </div>
                            {ADVANCE_LABEL[t.status] && (
                              <form action={advanceTaskStatus.bind(null, params.id, t.id, t.status)}>
                                <button type="submit" className="btn-hud">
                                  {ADVANCE_LABEL[t.status]}
                                </button>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty>
              {soloMias
                ? "No tenés ninguna tarea asignada."
                : "Todavía no hay tareas."}
            </Empty>
          )}
        </Panel>

        <Panel title="Nueva tarea" icon="check">
          <form action={createTask.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Título" name="title" required placeholder="Preparar pedido para Miraflores" />
            <Field
              label="Descripción"
              name="description"
              placeholder="Qué hay que hacer, con qué cantidades"
            />
            <Field
              label="Responsable"
              name="assigned_to"
              options={opcionesMiembros}
              hint="Se puede dejar sin asignar y decidirlo después."
            />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Prioridad"
                name="priority"
                defaultValue="medium"
                options={[
                  { value: "low", label: "Baja" },
                  { value: "medium", label: "Media" },
                  { value: "high", label: "Alta" },
                ]}
              />
              <Field label="Vence" name="due_date" type="date" />
            </div>
            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Agregar tarea
            </button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
