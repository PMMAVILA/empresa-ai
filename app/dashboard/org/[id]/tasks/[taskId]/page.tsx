import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import {
  advanceTaskStatus,
  reopenTask,
  assignTask,
  commentTask,
  deleteTask,
} from "../actions";

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  done: "Hecha",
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

const cuando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" }) : null;

/** "3 días", "4 horas". Sin decimales: el punto es el orden de
 *  magnitud, no la precisión. */
function transcurrido(desde: string, hasta: string): string {
  const ms = new Date(hasta).getTime() - new Date(desde).getTime();
  const horas = ms / 3_600_000;
  if (horas < 1) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (horas < 48) return `${Math.round(horas)} h`;
  return `${Math.round(horas / 24)} días`;
}

export default async function TaskDetailPage(props: {
  params: Promise<{ id: string; taskId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "tasks");

  const [{ data: tarea }, { data: comentarios }, { data: miembros }] = await Promise.all([
    supabase
      .from("tasks")
      .select(
        "id, title, description, status, priority, due_date, source, created_at, started_at, completed_at, assigned_to, profiles:assigned_to(full_name, email)"
      )
      .eq("id", params.taskId)
      .eq("organization_id", params.id)
      .maybeSingle(),
    supabase
      .from("task_comments")
      .select("id, body, status_at_time, created_at, created_by, profiles:created_by(full_name, email)")
      .eq("task_id", params.taskId)
      .order("created_at", { ascending: true }),
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name, email)")
      .eq("organization_id", params.id),
  ]);

  if (!tarea) notFound();

  const opcionesMiembros = [
    { value: "", label: "Sin asignar" },
    ...((miembros ?? []) as { user_id: string; profiles: Perfil[] | Perfil | null }[]).map((m) => ({
      value: m.user_id,
      label: nombreDe(m.profiles) ?? m.user_id.slice(0, 8),
    })),
  ];

  const hoy = new Date().toISOString().slice(0, 10);
  const vencida = tarea.status !== "done" && tarea.due_date && tarea.due_date < hoy;

  // La línea de tiempo mezcla los hitos de estado con los comentarios
  // en un solo orden cronológico: son la misma historia contada por
  // dos fuentes, y separadas obligan a ir y venir entre dos listas.
  const hitos: { at: string; texto: string; autor?: string | null; nota?: string }[] = [
    { at: tarea.created_at, texto: "Se creó la tarea" },
  ];
  if (tarea.started_at) {
    hitos.push({
      at: tarea.started_at,
      texto: "Arrancó",
      nota: `${transcurrido(tarea.created_at, tarea.started_at)} después de creada`,
    });
  }
  if (tarea.completed_at) {
    hitos.push({
      at: tarea.completed_at,
      texto: "Se marcó hecha",
      nota: tarea.started_at
        ? `${transcurrido(tarea.started_at, tarea.completed_at)} de ejecución`
        : undefined,
    });
  }
  for (const c of (comentarios ?? []) as Array<{
    id: string;
    body: string;
    status_at_time: string | null;
    created_at: string;
    profiles: Perfil[] | Perfil | null;
  }>) {
    hitos.push({
      at: c.created_at,
      texto: c.body,
      autor: nombreDe(c.profiles) ?? "Alguien del equipo",
      nota: c.status_at_time ? `estaba ${STATUS_LABELS[c.status_at_time] ?? c.status_at_time}` : undefined,
    });
  }
  hitos.sort((a, b) => a.at.localeCompare(b.at));

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="tasks"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead title={tarea.title.toUpperCase()} description={tarea.description ?? undefined} />
      <ErrorBanner message={searchParams.error} />

      <Link href={`/dashboard/org/${params.id}/tasks`} className="btn-hud relative z-10 mb-4 inline-flex no-underline">
        Volver a tareas
      </Link>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Estado" icon="check">
          <div className="relative z-10 flex flex-col gap-3">
            <div className="rows">
              <div className="row">
                <div className="row-main">
                  <div className="row-t">{STATUS_LABELS[tarea.status] ?? tarea.status}</div>
                  <div className="row-s">
                    Prioridad {PRIORIDAD[tarea.priority] ?? tarea.priority}
                    {tarea.due_date && (
                      <span style={vencida ? { color: "var(--spark)" } : undefined}>
                        {" · "}
                        {vencida ? "venció el " : "vence el "}
                        {tarea.due_date}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  {ADVANCE_LABEL[tarea.status] && (
                    <form action={advanceTaskStatus.bind(null, params.id, tarea.id, tarea.status)}>
                      <button type="submit" className="btn-hud btn-hud-primary">
                        {ADVANCE_LABEL[tarea.status]}
                      </button>
                    </form>
                  )}
                  {tarea.status === "done" && (
                    <form action={reopenTask.bind(null, params.id, tarea.id)}>
                      <button type="submit" className="btn-hud">
                        Reabrir
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>

            <form action={assignTask.bind(null, params.id, tarea.id)} className="flex flex-col gap-2">
              <Field
                label="Responsable"
                name="assigned_to"
                defaultValue={tarea.assigned_to ?? ""}
                options={opcionesMiembros}
              />
              <button type="submit" className="btn-hud self-start">
                Cambiar responsable
              </button>
            </form>

            <DeleteButton
              action={deleteTask.bind(null, params.id, tarea.id)}
              confirmText="¿Eliminar esta tarea? Se van también sus comentarios y no se puede deshacer."
            />
          </div>
        </Panel>

        <Panel title="Seguimiento" icon="clock">
          <div className="relative z-10 flex flex-col gap-3">
            {hitos.length > 0 ? (
              <div className="rows">
                {hitos.map((h, i) => (
                  <div key={i} className="row">
                    <div className="row-main">
                      <div className="row-t">
                        {h.autor ? `${h.autor}: ${h.texto}` : h.texto}
                      </div>
                      <div className="row-s">
                        {cuando(h.at)}
                        {h.nota ? ` · ${h.nota}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>Sin movimientos todavía.</Empty>
            )}

            <form action={commentTask.bind(null, params.id, tarea.id)} className="flex flex-col gap-2">
              <Field label="Agregar un comentario" name="body">
                <textarea
                  id="f-body"
                  name="body"
                  rows={3}
                  required
                  placeholder="El proveedor confirma entrega para el jueves"
                />
              </Field>
              <button type="submit" className="btn-hud btn-hud-primary self-start">
                Comentar
              </button>
            </form>
          </div>
        </Panel>
      </div>
    </OrgShell>
  );
}
