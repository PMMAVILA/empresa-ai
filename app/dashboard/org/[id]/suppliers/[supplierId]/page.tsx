import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateSupplier, deleteSupplier } from "../actions";
import { DeleteButton } from "@/components/DeleteButton";

export default async function SupplierDetailPage({
  params,
  searchParams,
}: {
  params: { id: string; supplierId: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: supplier } = await supabase
    .from("suppliers")
    .select("id, name, email, phone, tax_id, address")
    .eq("id", params.supplierId)
    .single();

  if (!supplier) {
    redirect(`/dashboard/org/${params.id}/suppliers`);
  }

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}/suppliers`} className="text-xs underline text-gray-500">
          ← Proveedores
        </Link>
        <h1 className="text-xl font-semibold">Editar proveedor</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <form
        action={updateSupplier.bind(null, params.id, params.supplierId)}
        className="w-full max-w-md flex flex-col gap-2"
      >
        <input
          name="name"
          placeholder="Nombre"
          required
          defaultValue={supplier.name ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="email"
          type="email"
          placeholder="Email"
          defaultValue={supplier.email ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="phone"
          placeholder="Teléfono"
          defaultValue={supplier.phone ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="tax_id"
          placeholder="RUC/DNI"
          defaultValue={supplier.tax_id ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="address"
          placeholder="Dirección"
          defaultValue={supplier.address ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
          Guardar cambios
        </button>
      </form>

      <DeleteButton
        action={deleteSupplier.bind(null, params.id, params.supplierId)}
        confirmText={`¿Eliminar a ${supplier.name}? Esta acción no se puede deshacer.`}
      />
    </main>
  );
}
