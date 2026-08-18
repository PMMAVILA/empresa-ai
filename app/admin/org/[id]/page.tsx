import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/admin";
import { DeleteButton } from "@/components/DeleteButton";
import ViewPermissionsEditor from "@/components/ViewPermissionsEditor";
import { PLAN_LABELS, type Plan } from "@/lib/freemium/limits";
import {
  updateOrgPlanAsAdmin,
  removeMemberAsAdmin,
  restoreOrgFromDetail,
  deleteOrgFromDetail,
  hardDeleteOrgFromDetail,
  joinOrgFromDetail,
  setViewPermissionAsAdmin,
} from "./actions";

const ROLE_LABELS: Record<string, string> = {
  owner: "Dueño/a",
  admin: "Admin",
  manager: "Manager",
  accountant: "Contador/a",
  employee: "Empleado/a",
  viewer: "Solo lectura",
};

export default async function AdminOrgDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  // admin_list_organizations() ya bypasea RLS (security definer) —
  // se filtra acá porque no hace falta otra RPC solo para traer una.
  const { data: orgs } = await supabase.rpc("admin_list_organizations");
  const org = (orgs ?? []).find((o: any) => o.id === params.id);

  if (!org) {
    return (
      <main className="min-h-screen flex flex-col items-center gap-4 px-6 py-10">
        <Link href="/admin" className="text-xs underline text-gray-500">
          ← Control maestro
        </Link>
        <p className="text-sm text-gray-500">Esa organización no existe.</p>
      </main>
    );
  }

  const [{ data: members }, { data: deniedRows }] = await Promise.all([
    supabase.rpc("admin_list_members", { org_id: params.id }),
    supabase.rpc("admin_list_view_permissions", { org_id: params.id }),
  ]);
  const denied = new Set<string>((deniedRows ?? []).map((d: any) => `${d.role}:${d.view_key}`));

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href="/admin" className="text-xs underline text-gray-500">
          ← Control maestro
        </Link>
        <h1 className="text-xl font-semibold">
          {org.name}
          {org.deleted_at && <span className="ml-2 text-sm text-red-600">(eliminada)</span>}
        </h1>
        <p className="text-xs text-gray-500">{org.business_type ?? "sin rubro"}</p>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-md flex flex-col gap-4">
        <form
          action={updateOrgPlanAsAdmin.bind(null, org.id)}
          className="border rounded-lg p-4 flex flex-col gap-2"
        >
          <label className="text-xs text-gray-500" htmlFor="plan">
            Plan contratado
          </label>
          <select id="plan" name="plan" defaultValue={org.plan} className="border rounded px-3 py-2 text-sm">
            {(Object.keys(PLAN_LABELS) as Plan[]).map((p) => (
              <option key={p} value={p}>
                {PLAN_LABELS[p]}
              </option>
            ))}
          </select>
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm mt-2">
            Guardar plan
          </button>
        </form>

        <div className="border rounded-lg p-4 flex flex-col gap-3">
          <h2 className="text-xs text-gray-500 font-semibold">Equipo ({(members ?? []).length})</h2>
          {(members ?? []).map((m: any) => (
            <div key={m.member_id} className="flex items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="text-sm">{m.full_name || m.email}</span>
                <span className="text-xs text-gray-500">
                  {m.email} · {ROLE_LABELS[m.role] ?? m.role}
                </span>
              </div>
              <DeleteButton
                action={removeMemberAsAdmin.bind(null, org.id, m.user_id)}
                confirmText={`¿Sacar a ${m.full_name || m.email} de "${org.name}"?`}
                label="Sacar"
                compact
              />
            </div>
          ))}
        </div>

        {!org.deleted_at && (
          <>
            <form action={joinOrgFromDetail.bind(null, org.id)}>
              <button type="submit" className="border rounded px-3 py-2 text-sm w-full">
                Ver por dentro (unirme como viewer)
              </button>
            </form>

            <div className="border rounded-lg p-4 flex flex-col gap-3">
              <h2 className="text-xs text-gray-500 font-semibold">Vistas aprobadas por rol</h2>
              <p className="text-xs text-gray-500">
                Tildado = puede ver esa sección. `owner` siempre ve todo.
              </p>
              <ViewPermissionsEditor
                denied={denied}
                action={setViewPermissionAsAdmin.bind(null, org.id)}
              />
            </div>
          </>
        )}

        <div className="border border-red-300 rounded-lg p-4 flex flex-col gap-2">
          <h2 className="text-xs text-red-600 font-semibold">Zona de peligro</h2>
          {org.deleted_at ? (
            <>
              <form action={restoreOrgFromDetail.bind(null, org.id)}>
                <button type="submit" className="border rounded px-3 py-2 text-sm w-full">
                  Restaurar organización
                </button>
              </form>
              <DeleteButton
                action={hardDeleteOrgFromDetail.bind(null, org.id)}
                confirmText={`¿Eliminar PERMANENTEMENTE "${org.name}"? Esto SÍ borra todo de verdad — no se puede deshacer ni restaurar.`}
                label="Eliminar permanentemente"
              />
            </>
          ) : (
            <DeleteButton
              action={deleteOrgFromDetail.bind(null, org.id)}
              confirmText={`¿Eliminar "${org.name}"? No se pierde información, se puede restaurar acá mismo.`}
              label="Eliminar organización"
            />
          )}
        </div>
      </div>
    </main>
  );
}
