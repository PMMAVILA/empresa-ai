import Link from "next/link";
import AdminNav from "@/components/AdminNav";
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
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-4xl flex flex-col gap-1 text-center">
        <h1 className="text-xl font-semibold">Control maestro</h1>
        <p className="text-xs text-gray-500">
          Todas las organizaciones de la plataforma. Solo vos ves esta pantalla.
        </p>
      </div>

      <AdminNav active="orgs" />

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-4xl text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-4xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-gray-500">
              <th className="pb-2">Nombre</th>
              <th className="pb-2">Plan</th>
              <th className="pb-2">Creada</th>
              <th className="pb-2">Archivada</th>
              <th className="pb-2">Miembros</th>
              <th className="pb-2">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {(orgs ?? []).map((org: any) => (
              <tr key={org.id} className="border-t" style={org.deleted_at ? { opacity: 0.6 } : undefined}>
                <td className="py-2 pr-2 font-medium">
                  {org.name}
                  {org.business_type && (
                    <div className="text-[11px] font-normal text-gray-500">{org.business_type}</div>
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
                        <form action={restoreOrg.bind(null, org.id)}>
                          <button type="submit" className="border rounded px-2 py-1">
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
                        <Link href={`/admin/org/${org.id}`} className="border rounded px-2 py-1 no-underline">
                          Gestionar
                        </Link>
                        <form action={joinOrgAsAdmin.bind(null, org.id)}>
                          <button type="submit" className="border rounded px-2 py-1">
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

        {(orgs ?? []).length === 0 && (
          <p className="text-xs text-gray-500 text-center py-4">Todavía no hay organizaciones.</p>
        )}
      </div>

      <details className="w-full max-w-4xl border-t pt-4">
        <summary className="text-xs text-gray-500 cursor-pointer">
          Crear organización directo (sin pasar por el onboarding con IA)
        </summary>
        <form action={createOrgAsAdmin} className="mt-3 flex gap-2 max-w-md">
          <input
            name="name"
            placeholder="Nombre de la organización"
            required
            className="border rounded px-3 py-2 text-sm flex-1"
          />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Crear
          </button>
        </form>
        <p className="mt-1 text-[11px] text-gray-500">
          Se crea sin owner — asignalo después desde Usuarios.
        </p>
      </details>
    </main>
  );
}
