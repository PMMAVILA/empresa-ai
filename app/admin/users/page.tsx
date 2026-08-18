import Link from "next/link";
import AdminNav from "@/components/AdminNav";
import { requirePlatformAdmin } from "@/lib/admin";
import { inviteUser } from "./actions";

function fecha(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-PE", { year: "numeric", month: "short", day: "numeric" });
}

export default async function AdminUsersPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  const { data: users } = await supabase.rpc("admin_list_users");

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-3xl flex flex-col gap-1 text-center">
        <h1 className="text-xl font-semibold">Usuarios</h1>
        <p className="text-xs text-gray-500">Todas las cuentas de la plataforma.</p>
      </div>

      <AdminNav active="users" />

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-3xl text-center">{searchParams.error}</p>
      )}

      <form action={inviteUser} className="w-full max-w-3xl flex gap-2">
        <input
          name="email"
          type="email"
          placeholder="email@ejemplo.com"
          required
          className="border rounded px-3 py-2 text-sm flex-1"
        />
        <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
          Invitar usuario
        </button>
      </form>
      <p className="w-full max-w-3xl text-[11px] text-gray-500 -mt-4">
        Supabase manda un email de invitación — la persona pone su propia contraseña, nunca se maneja acá.
      </p>

      <div className="w-full max-w-3xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-gray-500">
              <th className="pb-2">Email</th>
              <th className="pb-2">Nombre</th>
              <th className="pb-2">Alta</th>
              <th className="pb-2">Organizaciones</th>
              <th className="pb-2">Estado</th>
              <th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {(users ?? []).map((u: any) => {
              const banned = u.banned_until && new Date(u.banned_until) > new Date();
              return (
                <tr key={u.id} className="border-t" style={banned ? { opacity: 0.6 } : undefined}>
                  <td className="py-2 pr-2">{u.email}</td>
                  <td className="py-2 pr-2">{u.full_name || "—"}</td>
                  <td className="py-2 pr-2">{fecha(u.created_at)}</td>
                  <td className="py-2 pr-2">{u.org_count}</td>
                  <td className="py-2 pr-2">{banned ? "Dado de baja" : "Activo"}</td>
                  <td className="py-2">
                    <Link href={`/admin/users/${u.id}`} className="border rounded px-2 py-1 no-underline">
                      Editar
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {(users ?? []).length === 0 && (
          <p className="text-xs text-gray-500 text-center py-4">Todavía no hay usuarios.</p>
        )}
      </div>
    </main>
  );
}
