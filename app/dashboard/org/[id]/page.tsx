import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { addMember } from "./actions";

const ROLES = ["owner", "admin", "manager", "accountant", "employee", "viewer"];

export default async function OrgMembersPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("id, name")
    .eq("id", params.id)
    .single();

  if (!org) {
    redirect("/dashboard");
  }

  const { data: members } = await supabase
    .from("organization_members")
    .select("id, role, user_id, profiles(email, full_name)")
    .eq("organization_id", params.id);

  const isAdmin = members?.some(
    (m: any) => m.user_id === user.sub && ["owner", "admin"].includes(m.role)
  );

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href="/dashboard" className="text-xs underline text-gray-500">
          ← Mis organizaciones
        </Link>
        <h1 className="text-xl font-semibold">{org.name}</h1>
      </div>

      <div className="flex gap-4 text-sm">
        <Link href={`/dashboard/org/${params.id}/chat`} className="underline">
          Hablar con el asistente
        </Link>
        <Link href={`/dashboard/org/${params.id}/customers`} className="underline">
          Clientes
        </Link>
        <Link href={`/dashboard/org/${params.id}/suppliers`} className="underline">
          Proveedores
        </Link>
        <Link href={`/dashboard/org/${params.id}/products`} className="underline">
          Productos
        </Link>
        <Link href={`/dashboard/org/${params.id}/transactions`} className="underline">
          Transacciones
        </Link>
        <Link href={`/dashboard/org/${params.id}/inventory`} className="underline">
          Inventario
        </Link>
        <Link href={`/dashboard/org/${params.id}/documents`} className="underline">
          Documentos
        </Link>
        <Link href={`/dashboard/org/${params.id}/photos`} className="underline">
          Fotos
        </Link>
        <Link href={`/dashboard/org/${params.id}/audit`} className="underline">
          Auditoría
        </Link>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-500">Miembros</h2>
        <ul className="flex flex-col gap-2">
          {members?.map((m: any) => (
            <li
              key={m.id}
              className="border rounded px-3 py-2 flex justify-between items-center text-sm"
            >
              <span>{m.profiles?.full_name || m.profiles?.email}</span>
              <span className="text-gray-500">{m.role}</span>
            </li>
          ))}
        </ul>

        {isAdmin && (
          <form
            action={addMember.bind(null, params.id)}
            className="flex flex-col gap-2 border-t pt-3 mt-2"
          >
            <input
              name="email"
              type="email"
              placeholder="Email (debe tener cuenta ya creada)"
              required
              className="border rounded px-3 py-2 text-sm"
            />
            <select name="role" className="border rounded px-3 py-2 text-sm">
              {ROLES.filter((r) => r !== "owner").map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="bg-black text-white rounded px-3 py-2 text-sm"
            >
              Agregar miembro
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
