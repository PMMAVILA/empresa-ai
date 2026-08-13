import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateProduct, deleteProduct } from "../actions";
import { DeleteButton } from "@/components/DeleteButton";

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: { id: string; productId: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: product } = await supabase
    .from("products")
    .select("id, name, sku, price, cost")
    .eq("id", params.productId)
    .single();

  if (!product) {
    redirect(`/dashboard/org/${params.id}/products`);
  }

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}/products`} className="text-xs underline text-gray-500">
          ← Productos
        </Link>
        <h1 className="text-xl font-semibold">Editar producto</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <form
        action={updateProduct.bind(null, params.id, params.productId)}
        className="w-full max-w-md flex flex-col gap-2"
      >
        <input
          name="name"
          placeholder="Nombre"
          required
          defaultValue={product.name ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="sku"
          placeholder="SKU"
          defaultValue={product.sku ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="price"
          type="number"
          step="0.01"
          placeholder="Precio"
          defaultValue={product.price ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="cost"
          type="number"
          step="0.01"
          placeholder="Costo"
          defaultValue={product.cost ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
          Guardar cambios
        </button>
      </form>

      <DeleteButton
        action={deleteProduct.bind(null, params.id, params.productId)}
        confirmText={`¿Eliminar ${product.name}? Esta acción no se puede deshacer.`}
      />
    </main>
  );
}
