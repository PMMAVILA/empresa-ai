import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createSupplier } from "./actions";

export default async function SuppliersPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("id, name, email, phone, tax_id, address")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Proveedores</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {suppliers?.map((s) => (
            <li key={s.id} className="border rounded px-3 py-2 text-sm">
              <Link href={`/dashboard/org/${params.id}/suppliers/${s.id}`} className="font-medium underline">
                {s.name}
              </Link>
              <p className="text-gray-500">
                {[s.email, s.phone, s.tax_id].filter(Boolean).join(" · ")}
              </p>
              {s.address && <p className="text-gray-500">{s.address}</p>}
            </li>
          ))}
          {suppliers?.length === 0 && (
            <p className="text-sm text-gray-500">Todavía no hay proveedores.</p>
          )}
        </ul>

        <form
          action={createSupplier.bind(null, params.id)}
          className="flex flex-col gap-2 border-t pt-3 mt-2"
        >
          <input name="name" placeholder="Nombre" required className="border rounded px-3 py-2 text-sm" />
          <input name="email" type="email" placeholder="Email" className="border rounded px-3 py-2 text-sm" />
          <input name="phone" placeholder="Teléfono" className="border rounded px-3 py-2 text-sm" />
          <input name="tax_id" placeholder="RUC/DNI" className="border rounded px-3 py-2 text-sm" />
          <input name="address" placeholder="Dirección" className="border rounded px-3 py-2 text-sm" />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Agregar proveedor
          </button>
        </form>
      </div>
    </main>
  );
}
