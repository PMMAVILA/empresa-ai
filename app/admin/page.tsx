import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/admin";
import { DeleteButton } from "@/components/DeleteButton";
import { restoreOrg, deleteOrgAsAdmin, joinOrgAsAdmin } from "./actions";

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
      <div className="w-full max-w-2xl flex flex-col gap-1 text-center">
        <Link href="/dashboard" className="text-xs underline text-gray-500">
          ← Volver
        </Link>
        <h1 className="text-xl font-semibold">Control maestro</h1>
        <p className="text-xs text-gray-500">
          Todas las organizaciones de la plataforma. Solo vos ves esta pantalla.
        </p>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-2xl text-center">{searchParams.error}</p>
      )}

      <div className="w-full max-w-2xl flex flex-col gap-2">
        {(orgs ?? []).map((org: any) => (
          <div
            key={org.id}
            className="border rounded-lg p-4 flex flex-wrap items-center gap-3 justify-between"
            style={org.deleted_at ? { opacity: 0.6 } : undefined}
          >
            <div className="flex flex-col">
              <span className="text-sm font-semibold">
                {org.name}
                {org.deleted_at && (
                  <span className="ml-2 text-xs text-red-600 font-normal">Eliminada</span>
                )}
              </span>
              <span className="text-xs text-gray-500">
                {org.business_type ?? "sin rubro"} · plan {org.plan} · {org.member_count} miembro(s)
              </span>
            </div>
            <div className="flex gap-2">
              {org.deleted_at ? (
                <form action={restoreOrg.bind(null, org.id)}>
                  <button type="submit" className="border rounded px-3 py-2 text-sm">
                    Restaurar
                  </button>
                </form>
              ) : (
                <>
                  <Link
                    href={`/admin/org/${org.id}`}
                    className="border rounded px-3 py-2 text-sm no-underline"
                  >
                    Gestionar
                  </Link>
                  <form action={joinOrgAsAdmin.bind(null, org.id)}>
                    <button type="submit" className="border rounded px-3 py-2 text-sm">
                      Ver por dentro
                    </button>
                  </form>
                  <DeleteButton
                    action={deleteOrgAsAdmin.bind(null, org.id)}
                    confirmText={`¿Eliminar "${org.name}"? Deja de ser visible para su equipo — no se pierde información, se puede restaurar acá mismo.`}
                    label="Eliminar"
                  />
                </>
              )}
            </div>
          </div>
        ))}

        {(orgs ?? []).length === 0 && (
          <p className="text-xs text-gray-500 text-center">Todavía no hay organizaciones.</p>
        )}
      </div>
    </main>
  );
}
