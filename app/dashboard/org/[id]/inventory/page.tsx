import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { recordMovement } from "./actions";

export default async function InventoryPage({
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

  const [{ data: inventory }, { data: products }] = await Promise.all([
    supabase
      .from("inventory")
      .select("id, quantity, products(name)")
      .eq("organization_id", params.id),
    supabase.from("products").select("id, name").eq("organization_id", params.id),
  ]);

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Inventario</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {inventory?.map((i: any) => (
            <li key={i.id} className="border rounded px-3 py-2 flex justify-between text-sm">
              <span>{i.products?.name}</span>
              <span className="text-gray-500">{i.quantity}</span>
            </li>
          ))}
          {inventory?.length === 0 && (
            <p className="text-sm text-gray-500">Sin stock registrado todavía.</p>
          )}
        </ul>

        <form
          action={recordMovement.bind(null, params.id)}
          className="flex flex-col gap-2 border-t pt-3 mt-2"
        >
          <select name="product_id" required className="border rounded px-3 py-2 text-sm">
            <option value="">-- producto --</option>
            {products?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select name="movement_type" className="border rounded px-3 py-2 text-sm">
            <option value="in">Entrada</option>
            <option value="out">Salida</option>
            <option value="adjustment">Ajuste (fija el stock exacto)</option>
          </select>
          <input
            name="quantity"
            type="number"
            step="0.01"
            placeholder="Cantidad"
            required
            className="border rounded px-3 py-2 text-sm"
          />
          <input name="notes" placeholder="Notas" className="border rounded px-3 py-2 text-sm" />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Registrar movimiento
          </button>
        </form>
      </div>
    </main>
  );
}
