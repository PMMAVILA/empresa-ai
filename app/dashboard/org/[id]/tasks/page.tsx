import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: tasks } = await supabase
    .from("tasks")
    .select("id, title, description, status, priority, due_date, source, created_at")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Tareas</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <form
          action={createTask.bind(null, params.id)}
          className="flex flex-col gap-2 border rounded p-3"
        >
          <input
            name="title"
            placeholder="Título"
            required
            className="border rounded px-3 py-2 text-sm"
          />
          <input
            name="description"
            placeholder="Descripción (opcional)"
            className="border rounded px-3 py-2 text-sm"
          />
          <div className="flex gap-1">
            <select name="priority" defaultValue="medium" className="border rounded px-2 py-1 text-xs flex-1">
              <option value="low">Prioridad baja</option>
              <option value="medium">Prioridad media</option>
              <option value="high">Prioridad alta</option>
            </select>
            <input type="date" name="due_date" className="border rounded px-2 py-1 text-xs flex-1" />
          </div>
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Agregar tarea
          </button>
        </form>

        {STATUS_ORDER.map((status) => {
          const group = (tasks ?? []).filter((t) => t.status === status);
          if (group.length === 0) return null;
          return (
            <div key={status} className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold text-gray-500">
                {STATUS_LABELS[status]} ({group.length})
              </h2>
              <ul className="flex flex-col gap-2">
                {group.map((t) => (
                  <li key={t.id} className="border rounded px-3 py-2 text-sm flex flex-col gap-1">
                    <div className="flex justify-between items-start gap-2">
                      <p className="font-medium">{t.title}</p>
                      <span className="text-[11px] text-gray-500">{SOURCE_LABELS[t.source] ?? t.source}</span>
                    </div>
                    {t.description && <p className="text-gray-500 text-xs">{t.description}</p>}
                    <p className="text-[11px] text-gray-500">
                      Prioridad: {t.priority}
                      {t.due_date && <> · Vence: {t.due_date}</>}
                    </p>
                    <div className="flex gap-2 mt-1">
                      {ADVANCE_LABEL[t.status] && (
                        <form action={advanceTaskStatus.bind(null, params.id, t.id, t.status)}>
                          <button type="submit" className="border rounded px-2 py-1 text-xs">
                            {ADVANCE_LABEL[t.status]}
                          </button>
                        </form>
                      )}
                      <DeleteButton
                        action={deleteTask.bind(null, params.id, t.id)}
                        confirmText="¿Eliminar esta tarea? Esta acción no se puede deshacer."
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {(tasks ?? []).length === 0 && (
          <p className="text-sm text-gray-500 text-center">Todavía no hay tareas.</p>
        )}
      </div>
    </main>
  );
}
