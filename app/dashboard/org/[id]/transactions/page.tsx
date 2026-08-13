import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import NewTransactionForm from "./NewTransactionForm";

export default async function TransactionsPage({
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

  const [
    { data: transactions },
    { data: customers },
    { data: suppliers },
    { data: products },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        "id, type, transaction_date, total, description, customers(name), suppliers(name)"
      )
      .eq("organization_id", params.id)
      .order("transaction_date", { ascending: false }),
    supabase.from("customers").select("id, name").eq("organization_id", params.id),
    supabase.from("suppliers").select("id, name").eq("organization_id", params.id),
    supabase.from("products").select("id, name").eq("organization_id", params.id),
  ]);

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Transacciones</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {transactions?.map((t: any) => (
            <li key={t.id} className="border rounded px-3 py-2 text-sm">
              <Link
                href={`/dashboard/org/${params.id}/transactions/${t.id}`}
                className="underline font-medium"
              >
                {t.type === "income" ? "Ingreso" : "Egreso"} — {t.transaction_date}
              </Link>
              <p className="text-gray-500">
                {t.customers?.name || t.suppliers?.name || t.description || ""} · Total: {t.total}
              </p>
            </li>
          ))}
          {transactions?.length === 0 && (
            <p className="text-sm text-gray-500">Todavía no hay transacciones.</p>
          )}
        </ul>

        <NewTransactionForm
          orgId={params.id}
          customers={customers ?? []}
          suppliers={suppliers ?? []}
          products={products ?? []}
        />
      </div>
    </main>
  );
}
