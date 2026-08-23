"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const volver = (orgId: string, error?: string) =>
  `/dashboard/org/${orgId}/tasks${error ? `?error=${encodeURIComponent(error)}` : ""}`;

export async function createTask(orgId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase.from("tasks").insert({
    organization_id: orgId,
    title: formData.get("title") as string,
    description: (formData.get("description") as string) || null,
    priority: (formData.get("priority") as string) || "medium",
    due_date: (formData.get("due_date") as string) || null,
    // Vacío = sin dueño. Se permite a propósito: una tarea que nace de
    // una alerta todavía no tiene a quién asignársele, y obligar a
    // elegir en ese momento haría que se le asigne a cualquiera.
    assigned_to: (formData.get("assigned_to") as string) || null,
    source: "manual",
  });

  if (error) redirect(volver(orgId, error.message));

  revalidatePath(volver(orgId));
}

const NEXT_STATUS: Record<string, string> = {
  pending: "in_progress",
  in_progress: "done",
};

export async function advanceTaskStatus(orgId: string, taskId: string, currentStatus: string) {
  const supabase = await createClient();

  const next = NEXT_STATUS[currentStatus];
  if (!next) return;

  // Las marcas de tiempo las pone un trigger (migración 0050), no acá:
  // el agente también cambia el estado con complete_task, y si cada
  // camino tuviera que acordarse de sellar la fecha, el reporte de
  // dilación mediría distinto según por dónde entró el cambio.
  const { error } = await supabase
    .from("tasks")
    .update({ status: next })
    .eq("id", taskId)
    .eq("organization_id", orgId);

  if (error) redirect(volver(orgId, error.message));

  revalidatePath(volver(orgId));
  revalidatePath(`/dashboard/org/${orgId}/tasks/${taskId}`);
}

/** Volver atrás. Existe porque "marqué hecha la que no era" es lo más
 *  común que pasa en un tablero de tareas, y sin esto la única salida
 *  era borrarla y perder los comentarios. */
export async function reopenTask(orgId: string, taskId: string) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("tasks")
    .update({ status: "in_progress" })
    .eq("id", taskId)
    .eq("organization_id", orgId);

  if (error) redirect(volver(orgId, error.message));

  revalidatePath(volver(orgId));
  revalidatePath(`/dashboard/org/${orgId}/tasks/${taskId}`);
}

export async function assignTask(orgId: string, taskId: string, formData: FormData) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("tasks")
    .update({ assigned_to: (formData.get("assigned_to") as string) || null })
    .eq("id", taskId)
    .eq("organization_id", orgId);

  if (error) redirect(volver(orgId, error.message));

  revalidatePath(`/dashboard/org/${orgId}/tasks/${taskId}`);
  revalidatePath(volver(orgId));
}

export async function commentTask(orgId: string, taskId: string, formData: FormData) {
  const supabase = await createClient();

  const body = ((formData.get("body") as string) || "").trim();
  if (!body) return;

  // Se guarda en qué estado estaba la tarea al comentar: leído meses
  // después, "no llegó el proveedor" sólo se entiende sabiendo en qué
  // punto se dijo.
  const { data: tarea } = await supabase
    .from("tasks")
    .select("status")
    .eq("id", taskId)
    .eq("organization_id", orgId)
    .maybeSingle();

  const { error } = await supabase.from("task_comments").insert({
    organization_id: orgId,
    task_id: taskId,
    body,
    status_at_time: tarea?.status ?? null,
  });

  if (error) redirect(`/dashboard/org/${orgId}/tasks/${taskId}?error=${encodeURIComponent(error.message)}`);

  revalidatePath(`/dashboard/org/${orgId}/tasks/${taskId}`);
}

export async function deleteTask(orgId: string, taskId: string) {
  const supabase = await createClient();

  // Los comentarios se van con la tarea (on delete cascade).
  const { error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", taskId)
    .eq("organization_id", orgId);

  if (error) redirect(volver(orgId, error.message));

  revalidatePath(volver(orgId));
  redirect(volver(orgId));
}
