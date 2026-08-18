import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/admin";
import { DeleteButton } from "@/components/DeleteButton";
import {
  updateUserName,
  banUser,
  reactivateUser,
  setMemberRoleFromForm,
  removeMemberFromOrgAsAdmin,
  addMemberAsAdmin,
} from "../actions";

const ROLES = ["owner", "admin", "manager", "accountant", "employee", "viewer"];
const ROLE_LABELS: Record<string, string> = {
  owner: "Dueño/a",
  admin: "Admin",
  manager: "Manager",
  accountant: "Contador/a",
  employee: "Empleado/a",
  viewer: "Solo lectura",
};

export default async function AdminUserDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  const [{ data: users }, { data: memberships }, { data: allOrgs }] = await Promise.all([
    supabase.rpc("admin_list_users"),
    supabase.rpc("admin_list_user_organizations", { target_user_id: params.id }),
    supabase.rpc("admin_list_organizations"),
  ]);

  const user = (users ?? []).find((u: any) => u.id === params.id);

  if (!user) {
    return (
      <main className="min-h-screen flex flex-col items-center gap-4 px-6 py-10">
        <Link href="/admin/users" className="text-xs underline text-gray-500">
          ← Usuarios
        </Link>
        <p className="text-sm text-gray-500">Ese usuario no existe.</p>
      </main>
    );
  }

  const banned = user.banned_until && new Date(user.banned_until) > new Date();
  const memberOrgIds = new Set((memberships ?? []).map((m: any) => m.organization_id));
  const otherOrgs = (allOrgs ?? []).filter((o: any) => !o.deleted_at && !memberOrgIds.has(o.id));

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href="/admin/users" className="text-xs underline text-gray-500">
          ← Usuarios
        </Link>
        <h1 className="text-xl font-semibold">
          {user.email}
          {banned && <span className="ml-2 text-sm text-red-600">(dado de baja)</span>}
        </h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-md flex flex-col gap-4">
        <form
          action={updateUserName.bind(null, params.id)}
          className="border rounded-lg p-4 flex flex-col gap-2"
        >
          <label className="text-xs text-gray-500" htmlFor="full_name">
            Nombre
          </label>
          <input
            id="full_name"
            name="full_name"
            defaultValue={user.full_name ?? ""}
            className="border rounded px-3 py-2 text-sm"
          />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm mt-1">
            Guardar nombre
          </button>
        </form>

        <div className="border rounded-lg p-4 flex flex-col gap-3">
          <h2 className="text-xs text-gray-500 font-semibold">
            Organizaciones ({(memberships ?? []).length})
          </h2>
          {(memberships ?? []).map((m: any) => (
            <div key={m.organization_id} className="flex items-center justify-between gap-2">
              <span className="text-sm">{m.org_name}</span>
              <div className="flex items-center gap-2">
                <form
                  action={setMemberRoleFromForm.bind(null, params.id, m.organization_id)}
                  className="flex items-center gap-1"
                >
                  <select name="role" defaultValue={m.role} className="border rounded px-2 py-1 text-xs">
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="border rounded px-2 py-1 text-xs">
                    ✓
                  </button>
                </form>
                <DeleteButton
                  action={removeMemberFromOrgAsAdmin.bind(null, params.id, m.organization_id)}
                  confirmText={`¿Sacar a ${user.email} de "${m.org_name}"?`}
                  label="Sacar"
                  compact
                />
              </div>
            </div>
          ))}
          {(memberships ?? []).length === 0 && (
            <p className="text-xs text-gray-500">No pertenece a ninguna organización.</p>
          )}

          {otherOrgs.length > 0 && (
            <form action={addMemberAsAdmin.bind(null, params.id)} className="flex flex-col gap-2 border-t pt-3">
              <label className="text-xs text-gray-500">Sumar a una organización</label>
              <select name="org_id" required className="border rounded px-2 py-1 text-xs">
                <option value="">-- elegí una organización --</option>
                {otherOrgs.map((o: any) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <select name="role" defaultValue="employee" className="border rounded px-2 py-1 text-xs">
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <button type="submit" className="border rounded px-3 py-2 text-sm">
                Agregar
              </button>
            </form>
          )}
        </div>

        <div className="border border-red-300 rounded-lg p-4 flex flex-col gap-2">
          <h2 className="text-xs text-red-600 font-semibold">Zona de peligro</h2>
          {banned ? (
            <form action={reactivateUser.bind(null, params.id)}>
              <button type="submit" className="border rounded px-3 py-2 text-sm w-full">
                Reactivar cuenta
              </button>
            </form>
          ) : (
            <DeleteButton
              action={banUser.bind(null, params.id)}
              confirmText={`¿Dar de baja a ${user.email}? No va a poder iniciar sesión hasta que lo reactives — no se borra ningún dato.`}
              label="Dar de baja"
            />
          )}
        </div>
      </div>
    </main>
  );
}
