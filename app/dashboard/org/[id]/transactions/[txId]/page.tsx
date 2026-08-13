import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { addPayment } from "../actions";

export default async function TransactionDetailPage({
  params,
  searchParams,
}: {
  params: { id: string; txId: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: tx } = await supabase
    .from("transactions")
    .select(
      "id, type, transaction_date, total, description, customers(name), suppliers(name)"
    )
    .eq("id", params.txId)
    .single();

  if (!tx) {
    redirect(`/dashboard/org/${params.id}/transactions`);
  }

  const [{ data: items }, { data: payments }] = await Promise.all([
    supabase
      .from("transaction_items")
      .select("id, description, quantity, unit_price, subtotal, products(name)")
      .eq("transaction_id", params.txId),
    supabase
      .from("payments")
      .select("id, amount, payment_date, method")
      .eq("transaction_id", params.txId)
      .order("payment_date", { ascending: false }),
  ]);

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link
          href={`/dashboard/org/${params.id}/transactions`}
          className="text-xs underline text-gray-500"
        >
          ← Transacciones
        </Link>
        <h1 className="text-xl font-semibold">
          {tx.type === "income" ? "Ingreso" : "Egreso"} — {tx.transaction_date}
        </h1>
        <p className="text-sm text-gray-500">
          {(tx as any).customers?.name || (tx as any).suppliers?.name || tx.description}
        </p>
        <p className="text-sm font-medium">Total: {tx.total}</p>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-500">Líneas</h2>
        <ul className="flex flex-col gap-2">
          {items?.map((it: any) => (
            <li
              key={it.id}
              className="border rounded px-3 py-2 text-sm flex justify-between"
            >
              <span>
                {it.products?.name || it.description} × {it.quantity}
              </span>
              <span>{it.subtotal}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="w-full max-w-md flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-500">Pagos</h2>
        <ul className="flex flex-col gap-2">
          {payments?.map((p) => (
            <li
              key={p.id}
              className="border rounded px-3 py-2 text-sm flex justify-between"
            >
              <span>
                {p.payment_date} · {p.method}
              </span>
              <span>{p.amount}</span>
            </li>
          ))}
          {payments?.length === 0 && (
            <p className="text-sm text-gray-500">Sin pagos registrados.</p>
          )}
        </ul>

        <form
          action={addPayment.bind(null, params.id, params.txId)}
          className="flex flex-col gap-2 border-t pt-3 mt-2"
        >
          <input
            name="amount"
            type="number"
            step="0.01"
            placeholder="Monto"
            required
            className="border rounded px-3 py-2 text-sm"
          />
          <input
            name="payment_date"
            type="date"
            required
            className="border rounded px-3 py-2 text-sm"
          />
          <input
            name="method"
            placeholder="Método (efectivo, transferencia...)"
            className="border rounded px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="bg-black text-white rounded px-3 py-2 text-sm"
          >
            Registrar pago
          </button>
        </form>
      </div>
    </main>
  );
}
