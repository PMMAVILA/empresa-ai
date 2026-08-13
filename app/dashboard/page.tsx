import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut, createOrganization } from "./actions";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const { data: memberships } = await supabase
    .from("organization_members")
    .select("role, organizations(id, name)")
    .eq("user_id", user.sub);

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col items-center gap-2 text-center">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <p className="text-sm text-gray-500">Sesión activa: {user.email}</p>
        <Link href="/dashboard/integrations" className="text-xs underline">
          Cuentas conectadas (Gmail/Calendar)
        </Link>
        <form action={signOut}>
          <button type="submit" className="border rounded px-3 py-2 text-sm">
            Cerrar sesión
          </button>
        </form>
      </div>

      <div className="w-full max-w-md flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-500">
          Mis organizaciones
        </h2>
        {memberships && memberships.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {memberships.map((m: any) => (
              <li
                key={m.organizations.id}
                className="border rounded px-3 py-2 flex justify-between items-center text-sm"
              >
                <Link href={`/dashboard/org/${m.organizations.id}`} className="underline">
                  {m.organizations.name}
                </Link>
                <span className="text-gray-500">{m.role}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-500">Todavía no tenés ninguna.</p>
        )}

        <form action={createOrganization} className="flex gap-2">
          <input
            name="name"
            placeholder="Nombre de la organización"
            required
            className="border rounded px-3 py-2 flex-1 text-sm"
          />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Crear
          </button>
        </form>
      </div>
    </main>
  );
}
