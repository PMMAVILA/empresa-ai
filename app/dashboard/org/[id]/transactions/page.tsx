import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { money } from "@/lib/money";
import NewTransactionForm from "./NewTransactionForm";

export default async function TransactionsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "transactions");

  const [{ data: transactions }, { data: customers }, { data: suppliers }, { data: products }, { data: locations }] =
    await Promise.all([
      supabase
        .from("transactions")
        .select(
          "id, type, transaction_date, total, currency, description, customers(name), suppliers(name)"
        )
        .eq("organization_id", params.id)
        .order("transaction_date", { ascending: false }),
      supabase.from("customers").select("id, name").eq("organization_id", params.id),
      supabase.from("suppliers").select("id, name").eq("organization_id", params.id),
      supabase.from("products").select("id, name").eq("organization_id", params.id),
      // Paso 27: si la organización no tiene sedes, el formulario no
      // muestra el selector y todo sigue igual que antes.
      supabase.from("locations").select("id, name").eq("organization_id", params.id),
    ]);

  const tx = (transactions ?? []) as any[];

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="transactions" email={user.email} deniedViews={deniedViews}>
      <PageHead title="TRANSACCIONES" description="Todo lo que entra y lo que sale." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${tx.length} movimientos`} icon="flow">
          {tx.length > 0 ? (
            <div className="rows">
              {tx.map((t) => {
                const ingreso = t.type === "income";
                return (
                  <Link
                    key={t.id}
                    href={`/dashboard/org/${params.id}/transactions/${t.id}`}
                    className="row no-underline"
                  >
                    <span
                      className="tick-dot"
                      style={{ color: ingreso ? "var(--amber)" : "var(--spark)" }}
                    />
                    <div className="row-main">
                      <div className="row-t">
                        {t.customers?.name || t.suppliers?.name || t.description || "Sin referencia"}
                      </div>
                      <div className="row-s">
                        {ingreso ? "Ingreso" : "Egreso"} · {t.transaction_date}
                      </div>
                    </div>
                    <div className={`row-v ${ingreso ? "pos" : "neg"}`}>
                      {ingreso ? "+" : "−"} {money(Number(t.total ?? 0), t.currency)}
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <Empty>Todavía no hay transacciones. Cargá la primera con el formulario de al lado.</Empty>
          )}
        </Panel>

        <Panel title="Nueva transacción" icon="flow">
          <div className="relative z-10">
            <NewTransactionForm
              orgId={params.id}
              customers={customers ?? []}
              suppliers={suppliers ?? []}
              products={products ?? []}
              locations={locations ?? []}
            />
          </div>
        </Panel>
      </div>
    </OrgShell>
  );
}
