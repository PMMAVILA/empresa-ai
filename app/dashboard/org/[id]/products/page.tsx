import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createProduct } from "./actions";

export default async function ProductsPage({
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

  const { data: products } = await supabase
    .from("products")
    .select("id, name, sku, price, cost")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Productos</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {products?.map((p) => (
            <li key={p.id} className="border rounded px-3 py-2 text-sm">
              <Link href={`/dashboard/org/${params.id}/products/${p.id}`} className="font-medium underline">
                {p.name} {p.sku && <span className="text-gray-400">({p.sku})</span>}
              </Link>
              <p className="text-gray-500">
                {p.price != null && `Precio: ${p.price}`}
                {p.price != null && p.cost != null && " · "}
                {p.cost != null && `Costo: ${p.cost}`}
              </p>
            </li>
          ))}
          {products?.length === 0 && (
            <p className="text-sm text-gray-500">Todavía no hay productos.</p>
          )}
        </ul>

        <form
          action={createProduct.bind(null, params.id)}
          className="flex flex-col gap-2 border-t pt-3 mt-2"
        >
          <input name="name" placeholder="Nombre" required className="border rounded px-3 py-2 text-sm" />
          <input name="sku" placeholder="SKU" className="border rounded px-3 py-2 text-sm" />
          <input name="price" type="number" step="0.01" placeholder="Precio" className="border rounded px-3 py-2 text-sm" />
          <input name="cost" type="number" step="0.01" placeholder="Costo" className="border rounded px-3 py-2 text-sm" />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Agregar producto
          </button>
        </form>
      </div>
    </main>
  );
}
