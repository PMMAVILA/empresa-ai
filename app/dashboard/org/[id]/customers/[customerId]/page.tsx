import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateCustomer, deleteCustomer } from "../actions";
import { DeleteButton } from "@/components/DeleteButton";

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: { id: string; customerId: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: customer } = await supabase
    .from("customers")
    .select("id, name, email, phone, tax_id, address")
    .eq("id", params.customerId)
    .single();

  if (!customer) {
    redirect(`/dashboard/org/${params.id}/customers`);
  }

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}/customers`} className="text-xs underline text-gray-500">
          ← Clientes
        </Link>
        <h1 className="text-xl font-semibold">Editar cliente</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">{searchParams.error}</p>
      )}

      <form
        action={updateCustomer.bind(null, params.id, params.customerId)}
        className="w-full max-w-md flex flex-col gap-2"
      >
        <input
          name="name"
          placeholder="Nombre"
          required
          defaultValue={customer.name ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="email"
          type="email"
          placeholder="Email"
          defaultValue={customer.email ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="phone"
          placeholder="Teléfono"
          defaultValue={customer.phone ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="tax_id"
          placeholder="RUC/DNI"
          defaultValue={customer.tax_id ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <input
          name="address"
          placeholder="Dirección"
          defaultValue={customer.address ?? ""}
          className="border rounded px-3 py-2 text-sm"
        />
        <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
          Guardar cambios
        </button>
      </form>

      <DeleteButton
        action={deleteCustomer.bind(null, params.id, params.customerId)}
        confirmText={`¿Eliminar a ${customer.name}? Esta acción no se puede deshacer.`}
      />
    </main>
  );
}
