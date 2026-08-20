import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import FiltroPeriodo from "@/components/FiltroPeriodo";
import Kpi from "@/components/Kpi";
import { money } from "@/lib/money";
import { rangoDesdeParams, type PeriodType } from "@/lib/reports/periods";
import NewTransactionForm from "./NewTransactionForm";

/** Cuántos movimientos por página. Con tres meses de ventas la lista
 *  entera son más de mil filas: traerlas todas para mostrar veinte es
 *  lo que hacía lenta esta pantalla. */
const POR_PAGINA = 25;

type Params = {
  error?: string;
  periodo?: string;
  desde?: string;
  hasta?: string;
  sede?: string;
  tipo?: string;
  page?: string;
};

export default async function TransactionsPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "transactions");

  const rango = rangoDesdeParams(searchParams.periodo, searchParams.desde, searchParams.hasta);
  const sede = searchParams.sede || null;
  const tipo = searchParams.tipo === "income" || searchParams.tipo === "expense"
    ? searchParams.tipo
    : null;
  const pagina = Math.max(1, Number(searchParams.page ?? 1) || 1);
  const desdeFila = (pagina - 1) * POR_PAGINA;

  let consulta = supabase
    .from("transactions")
    .select(
      "id, type, transaction_date, total, discount_total, currency, description, payment_method, customers(name), suppliers(name)",
      { count: "exact" }
    )
    .eq("organization_id", params.id)
    .gte("transaction_date", rango.start)
    .lte("transaction_date", rango.end)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(desdeFila, desdeFila + POR_PAGINA - 1);

  if (tipo) consulta = consulta.eq("type", tipo);
  if (sede) consulta = consulta.eq("location_id", sede);

  const [
    { data: transactions, count },
    { data: resumen },
    { data: customers },
    { data: suppliers },
    { data: products },
    { data: locations },
  ] = await Promise.all([
    consulta,
    // El resumen sale agregado en la base (migración 0048): sumar en
    // JavaScript exigiría traerse las mil filas que la paginación
    // justamente evita.
    supabase.rpc("reporte_resumen", {
      org_id: params.id,
      p_desde: rango.start,
      p_hasta: rango.end,
      p_location_id: sede,
    }),
    supabase.from("customers").select("id, name").eq("organization_id", params.id),
    supabase.from("suppliers").select("id, name").eq("organization_id", params.id),
    supabase.from("products").select("id, name").eq("organization_id", params.id),
    // Paso 27: si la organización no tiene sedes, el formulario no
    // muestra el selector y todo sigue igual que antes.
    supabase.from("locations").select("id, name").eq("organization_id", params.id),
  ]);

  const tx = (transactions ?? []) as Array<{
    id: string;
    type: string;
    transaction_date: string;
    total: number | null;
    discount_total: number | null;
    currency?: string | null;
    description: string | null;
    payment_method: string | null;
    // PostgREST devuelve la relación embebida como arreglo aunque sea
    // uno a uno; de ahí `nombreDe`.
    customers?: { name: string }[] | { name: string } | null;
    suppliers?: { name: string }[] | { name: string } | null;
  }>;

  const nombreDe = (rel: { name: string }[] | { name: string } | null | undefined) =>
    (Array.isArray(rel) ? rel[0]?.name : rel?.name) ?? null;

  const r = (Array.isArray(resumen) ? resumen[0] : resumen) ?? {
    ingresos: 0,
    egresos: 0,
    utilidad: 0,
    descuentos: 0,
    ventas: 0,
    ticket_promedio: 0,
  };

  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  const conParams = (extra: Record<string, string>) => {
    const q = new URLSearchParams();
    if (searchParams.periodo) q.set("periodo", searchParams.periodo);
    if (searchParams.desde) q.set("desde", searchParams.desde);
    if (searchParams.hasta) q.set("hasta", searchParams.hasta);
    if (searchParams.sede) q.set("sede", searchParams.sede);
    if (searchParams.tipo) q.set("tipo", searchParams.tipo);
    for (const [k, v] of Object.entries(extra)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    return `/dashboard/org/${params.id}/transactions?${q.toString()}`;
  };

  const PESTANAS = [
    { valor: "", label: "Todo" },
    { valor: "income", label: "Ventas" },
    { valor: "expense", label: "Gastos" },
  ];

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="transactions"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="VENTAS Y GASTOS"
        description={`${rango.label} · del ${rango.start} al ${rango.end}. Las ventas y los gastos viven en la misma tabla pero se miran por separado — no son la misma pregunta.`}
      />
      <ErrorBanner message={searchParams.error} />

      <FiltroPeriodo
        action={`/dashboard/org/${params.id}/transactions`}
        periodo={(searchParams.periodo as PeriodType) ?? "monthly"}
        desde={searchParams.desde}
        hasta={searchParams.hasta}
        sede={searchParams.sede}
        locations={locations ?? []}
      >
        {searchParams.tipo && <input type="hidden" name="tipo" value={searchParams.tipo} />}
      </FiltroPeriodo>

      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Ingresos" valor={money(Number(r.ingresos))} tono="profit" />
        <Kpi label="Egresos" valor={money(Number(r.egresos))} tono="loss" />
        <Kpi
          label="Utilidad"
          valor={money(Number(r.utilidad))}
          tono={Number(r.utilidad) >= 0 ? "profit" : "loss"}
        />
        <Kpi
          label="Ticket promedio"
          valor={money(Number(r.ticket_promedio))}
          hint={`${r.ventas} ventas · ${money(Number(r.descuentos))} en descuentos`}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${total} movimientos`} icon="flow">
          <div className="tabs relative z-10">
            {PESTANAS.map((p) => (
              <Link
                key={p.valor || "todo"}
                href={conParams({ tipo: p.valor, page: "" })}
                className="tab no-underline"
                aria-current={(searchParams.tipo ?? "") === p.valor ? "page" : undefined}
              >
                {p.label}
              </Link>
            ))}
          </div>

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
                        {nombreDe(t.customers) || nombreDe(t.suppliers) || t.description || "Sin referencia"}
                      </div>
                      <div className="row-s">
                        {t.transaction_date}
                        {t.payment_method ? ` · ${t.payment_method}` : ""}
                        {Number(t.discount_total) > 0
                          ? ` · ${money(Number(t.discount_total), t.currency ?? undefined)} de descuento`
                          : ""}
                      </div>
                    </div>
                    <div className={`row-v ${ingreso ? "pos" : "neg"}`}>
                      {ingreso ? "+" : "−"} {money(Number(t.total ?? 0), t.currency ?? undefined)}
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <Empty>
              No hay movimientos en este período. Probá ampliar el rango de
              fechas o cargá el primero con el formulario de al lado.
            </Empty>
          )}

          {paginas > 1 && (
            <div className="relative z-10 mt-3 flex items-center justify-between text-sm">
              {pagina > 1 ? (
                <Link href={conParams({ page: String(pagina - 1) })} className="btn-hud">
                  Anterior
                </Link>
              ) : (
                <span />
              )}
              <span className="row-s">
                Página {pagina} de {paginas}
              </span>
              {pagina < paginas ? (
                <Link href={conParams({ page: String(pagina + 1) })} className="btn-hud">
                  Siguiente
                </Link>
              ) : (
                <span />
              )}
            </div>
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
