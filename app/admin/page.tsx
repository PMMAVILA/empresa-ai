import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { Icon } from "@/components/Icon";
import { requirePlatformAdmin } from "@/lib/admin";
import { DeleteButton } from "@/components/DeleteButton";
import {
  restoreOrg,
  deleteOrgAsAdmin,
  joinOrgAsAdmin,
  createOrgAsAdmin,
  hardDeleteOrgAsAdmin,
} from "./actions";

function fecha(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-PE", { year: "numeric", month: "short", day: "numeric" });
}

// Panel de control maestro de plataforma (no auto-otorgable desde la
// app — ver README y lib/admin.ts). Lista TODAS las organizaciones,
// incluidas las borradas (soft-delete), vía admin_list_organizations
// — la única forma de leer esto sin ser miembro real de cada una.
export default async function AdminPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  const { data: orgs } = await supabase.rpc("admin_list_organizations");

  return (
    <AdminShell active="orgs">
      <PageHead
        title="ORGANIZACIONES"
        description="Todas las organizaciones de la plataforma. Solo vos ves esta pantalla."
      />
      <ErrorBanner message={searchParams.error} />

      <div className="flex flex-col gap-4">
        <Panel title={`Organizaciones (${(orgs ?? []).length})`} icon="shield">
          <div className="relative z-10 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left">
                  <th className="label pb-2 font-normal">Nombre</th>
                  <th className="label pb-2 font-normal">Plan</th>
                  <th className="label pb-2 font-normal">Creada</th>
                  <th className="label pb-2 font-normal">Archivada</th>
                  <th className="label pb-2 font-normal">Miembros</th>
                  <th className="label pb-2 font-normal">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {(orgs ?? []).map((org: any) => (
                  <tr
                    key={org.id}
                    style={{
                      borderTop: "1px solid rgba(255,176,32,.07)",
                      opacity: org.deleted_at ? 0.55 : 1,
                    }}
                  >
                    <td className="py-2 pr-2 font-medium">
                      {org.name}
                      {org.business_type && (
                        <div className="row-s font-normal">{org.business_type}</div>
                      )}
                    </td>
                    <td className="py-2 pr-2">{org.plan}</td>
                    <td className="py-2 pr-2">{fecha(org.created_at)}</td>
                    <td className="py-2 pr-2">{fecha(org.deleted_at)}</td>
                    <td className="py-2 pr-2">{org.member_count}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-2">
                        {org.deleted_at ? (
                          <>
                            <Link
                              href={`/admin/org/${org.id}`}
                              className="btn-hud no-underline"
                              style={{ minHeight: 32, padding: "0 12px" }}
                            >
                              Gestionar
                            </Link>
                            {/* Pedido del usuario: también se puede ver
                                por dentro una organización dada de
                                baja, para inspeccionar sus datos antes
                                de restaurarla o borrarla de verdad. */}
                            <form action={joinOrgAsAdmin.bind(null, org.id)}>
                              <button type="submit" className="btn-hud" style={{ minHeight: 32, padding: "0 12px" }}>
                                Ver por dentro
                              </button>
                            </form>
                            <form action={restoreOrg.bind(null, org.id)}>
                              <button type="submit" className="btn-hud" style={{ minHeight: 32, padding: "0 12px" }}>
                                Restaurar
                              </button>
                            </form>
                            <DeleteButton
                              action={hardDeleteOrgAsAdmin.bind(null, org.id)}
                              confirmText={`¿Eliminar PERMANENTEMENTE "${org.name}"? Esto SÍ borra todo de verdad — no se puede deshacer ni restaurar.`}
                              label="Eliminar permanentemente"
                              compact
                            />
                          </>
                        ) : (
                          <>
                            <Link
                              href={`/admin/org/${org.id}`}
                              className="btn-hud no-underline"
                              style={{ minHeight: 32, padding: "0 12px" }}
                            >
                              Gestionar
                            </Link>
                            <form action={joinOrgAsAdmin.bind(null, org.id)}>
                              <button type="submit" className="btn-hud" style={{ minHeight: 32, padding: "0 12px" }}>
                                Ver por dentro
                              </button>
                            </form>
                            <DeleteButton
                              action={deleteOrgAsAdmin.bind(null, org.id)}
                              confirmText={`¿Eliminar "${org.name}"? Deja de ser visible para su equipo — no se pierde información, se puede restaurar acá mismo.`}
                              label="Eliminar"
                              compact
                            />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {(orgs ?? []).length === 0 && <Empty>Todavía no hay organizaciones.</Empty>}
          </div>
        </Panel>

        <Panel title="Crear organización directo" icon="bolt">
          <p className="row-s relative z-10 mb-3">
            Sin pasar por el onboarding con IA — se crea sin owner, asignalo
            después desde Usuarios.
          </p>
          <form action={createOrgAsAdmin} className="relative z-10 flex flex-col gap-2 sm:flex-row">
            <input
              name="name"
              placeholder="Nombre de la organización"
              required
              className="min-h-[44px] flex-1 text-sm"
            />
            <button type="submit" className="btn-hud btn-hud-primary">
              <Icon name="bolt" size={15} />
              Crear
            </button>
          </form>
        </Panel>
      </div>
    </AdminShell>
  );
}
