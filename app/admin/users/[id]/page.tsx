import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import Field from "@/components/Field";
import { requirePlatformAdmin } from "@/lib/admin";
import { DeleteButton } from "@/components/DeleteButton";
import {
  updateUserName,
  banUser,
  reactivateUser,
  deleteUserPermanently,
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
      <AdminShell active="users">
        <Link href="/admin/users" className="row-s no-underline">
          ← Usuarios
        </Link>
        <Empty>Ese usuario no existe.</Empty>
      </AdminShell>
    );
  }

  const banned = user.banned_until && new Date(user.banned_until) > new Date();
  const memberOrgIds = new Set((memberships ?? []).map((m: any) => m.organization_id));
  const otherOrgs = (allOrgs ?? []).filter((o: any) => !o.deleted_at && !memberOrgIds.has(o.id));

  return (
    <AdminShell active="users">
      <Link href="/admin/users" className="row-s no-underline">
        ← Usuarios
      </Link>
      <PageHead
        title={user.email}
        description={banned ? "Dado de baja" : undefined}
      />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Panel title="Nombre" icon="users">
            <form
              action={updateUserName.bind(null, params.id)}
              className="relative z-10 flex flex-col gap-2"
            >
              <Field label="Nombre completo" name="full_name" defaultValue={user.full_name ?? ""} />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">
                Guardar nombre
              </button>
            </form>
          </Panel>

          <Panel title={`Organizaciones (${(memberships ?? []).length})`} icon="shield">
            <div className="relative z-10 rows">
              {(memberships ?? []).map((m: any) => (
                <div key={m.organization_id} className="row">
                  <div className="row-main">
                    <div className="row-t">{m.org_name}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <form
                      action={setMemberRoleFromForm.bind(null, params.id, m.organization_id)}
                      className="flex items-center gap-1.5"
                    >
                      <select name="role" defaultValue={m.role} className="min-h-[36px] text-xs">
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className="icon-btn" style={{ width: 36, height: 36 }} aria-label="Guardar rol">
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
                <Empty>No pertenece a ninguna organización.</Empty>
              )}
            </div>

            {otherOrgs.length > 0 && (
              <form
                action={addMemberAsAdmin.bind(null, params.id)}
                className="relative z-10 mt-3 flex flex-col gap-2 pt-3"
                style={{ borderTop: "1px solid var(--line)" }}
              >
                <label className="label">Sumar a una organización</label>
                <select name="org_id" required defaultValue="" className="min-h-[40px] text-xs">
                  <option value="" disabled>
                    -- elegí una organización --
                  </option>
                  {otherOrgs.map((o: any) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <select name="role" defaultValue="employee" className="min-h-[40px] text-xs">
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-hud">
                  Agregar
                </button>
              </form>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Zona de peligro" icon="alert">
            <div className="relative z-10 flex flex-col gap-2">
              {banned ? (
                <>
                  <form action={reactivateUser.bind(null, params.id)}>
                    <button type="submit" className="btn-hud w-full">
                      Reactivar cuenta
                    </button>
                  </form>
                  {/* Mismo criterio que las organizaciones (pedido
                      explícito del usuario en esa pasada): el borrado
                      permanente solo se habilita sobre algo ya dado
                      de baja — doble confirmación contra un click
                      accidental sobre algo irreversible. */}
                  <DeleteButton
                    action={deleteUserPermanently.bind(null, params.id)}
                    confirmText={`¿Eliminar PERMANENTEMENTE a ${user.email}? Esto SÍ borra la cuenta de verdad — no se puede deshacer ni reactivar.`}
                    label="Eliminar permanentemente"
                  />
                </>
              ) : (
                <DeleteButton
                  action={banUser.bind(null, params.id)}
                  confirmText={`¿Dar de baja a ${user.email}? No va a poder iniciar sesión hasta que lo reactives — no se borra ningún dato.`}
                  label="Dar de baja"
                />
              )}
            </div>
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
