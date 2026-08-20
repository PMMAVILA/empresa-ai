import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { Icon } from "@/components/Icon";
import { requirePlatformAdmin } from "@/lib/admin";
import { inviteUser } from "./actions";

function fecha(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-PE", { year: "numeric", month: "short", day: "numeric" });
}

export default async function AdminUsersPage(props: {
  searchParams: Promise<{ error?: string; invited?: string }>;
}) {
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  const { data: users } = await supabase.rpc("admin_list_users");

  return (
    <AdminShell active="users">
      <PageHead title="USUARIOS" description="Todas las cuentas de la plataforma." />
      <ErrorBanner message={searchParams.error} />

      <div className="flex flex-col gap-4">
        {searchParams.invited && (
          <p
            role="status"
            className="relative z-10 rounded-lg border px-3 py-2.5 text-sm"
            style={{ borderColor: "rgba(255,176,32,.35)", background: "rgba(255,176,32,.08)" }}
          >
            Invitación enviada a <strong>{searchParams.invited}</strong>.
          </p>
        )}

        <Panel title="Invitar usuario" icon="users">
          <form action={inviteUser} className="relative z-10 flex flex-col gap-2 sm:flex-row">
            <input
              name="email"
              type="email"
              placeholder="email@ejemplo.com"
              required
              className="min-h-[44px] flex-1 text-sm"
            />
            <button type="submit" className="btn-hud btn-hud-primary">
              <Icon name="bolt" size={15} />
              Invitar
            </button>
          </form>
          <p className="row-s relative z-10 mt-2">
            Le manda un email con un link de invitación de un solo uso — pone
            su propia contraseña, nunca se maneja acá.
          </p>
        </Panel>

        <Panel title={`Usuarios (${(users ?? []).length})`} icon="users">
          <div className="relative z-10 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left">
                  <th className="label pb-2 font-normal">Email</th>
                  <th className="label pb-2 font-normal">Nombre</th>
                  <th className="label pb-2 font-normal">Alta</th>
                  <th className="label pb-2 font-normal">Organizaciones</th>
                  <th className="label pb-2 font-normal">Estado</th>
                  <th className="label pb-2 font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {(users ?? []).map((u: any) => {
                  const banned = u.banned_until && new Date(u.banned_until) > new Date();
                  return (
                    <tr
                      key={u.id}
                      style={{
                        borderTop: "1px solid rgba(255,176,32,.07)",
                        opacity: banned ? 0.55 : 1,
                      }}
                    >
                      <td className="py-2 pr-2">{u.email}</td>
                      <td className="py-2 pr-2">{u.full_name || "—"}</td>
                      <td className="py-2 pr-2">{fecha(u.created_at)}</td>
                      <td className="py-2 pr-2">{u.org_count}</td>
                      <td className="py-2 pr-2">
                        {banned ? (
                          <span className="chip chip-alta">Dado de baja</span>
                        ) : (
                          <span className="chip chip-media">Activo</span>
                        )}
                      </td>
                      <td className="py-2">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="btn-hud no-underline"
                          style={{ minHeight: 32, padding: "0 12px" }}
                        >
                          Editar
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {(users ?? []).length === 0 && <Empty>Todavía no hay usuarios.</Empty>}
          </div>
        </Panel>
      </div>
    </AdminShell>
  );
}
