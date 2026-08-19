import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Board, { type BoardItem } from "@/components/Board";
import { TrendChart } from "@/components/TrendChart";
import { PageHead, ErrorBanner } from "@/components/Page";
import { money, monedaComun } from "@/lib/money";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export default async function NucleoPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "nucleo");

  // Paso 17-18: agregados de transacciones. Volumen chico (negocio real
  // recién empezando) — se trae todo y se agrega acá en vez de sumar
  // una RPC/migración solo para esto.
  const [
    { data: allTx },
    { data: payments },
    { data: inventoryRows },
    { data: members },
    { data: alertas },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, type, total, currency, transaction_date")
      .eq("organization_id", params.id),
    supabase
      .from("payments")
      .select("transaction_id, amount")
      .eq("organization_id", params.id),
    supabase
      .from("inventory")
      .select("quantity, products(name, cost)")
      .eq("organization_id", params.id)
      .order("quantity", { ascending: true }),
    supabase
      .from("organization_members")
      .select("id, role, user_id, agent_code, profiles(email, full_name)")
      .eq("organization_id", params.id),
    // Las alertas se generaban todas las noches y se quedaban en la
    // tabla: el Núcleo no las mostraba y en el celular la sección
    // está dentro de "Más". O sea que el producto avisaba sólo si
    // alguien se acordaba de ir a preguntar.
    supabase
      .from("alerts")
      .select("id, type, priority, message")
      .eq("organization_id", params.id)
      .is("dismissed_at", null),
  ]);

  const tx = (allTx ?? []) as any[];
  const moneda = monedaComun(tx);
  const fmt = (n: number) => money(n, moneda);

  const now = new Date();
  const mesActual = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const porMes = new Map<string, { income: number; expense: number }>();
  let ingresosMes = 0;
  let egresosMes = 0;
  let ingresosTotal = 0;
  let egresosTotal = 0;

  for (const t of tx) {
    const total = Number(t.total) || 0;
    const key = String(t.transaction_date).slice(0, 7);
    const bucket = porMes.get(key) ?? { income: 0, expense: 0 };
    if (t.type === "income") {
      bucket.income += total;
      ingresosTotal += total;
      if (key === mesActual) ingresosMes += total;
    } else {
      bucket.expense += total;
      egresosTotal += total;
      if (key === mesActual) egresosMes += total;
    }
    porMes.set(key, bucket);
  }

  const utilidadMes = ingresosMes - egresosMes;
  const caja = ingresosTotal - egresosTotal;
  const hayDatos = tx.length > 0;

  const ultimos6 = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const b = porMes.get(key) ?? { income: 0, expense: 0 };
    return { label: MESES[d.getMonth()], income: b.income, expense: b.expense };
  });

  // Cuentas por cobrar/pagar: saldo sin cubrir (total menos lo pagado).
  const pagadoPorTx = new Map<string, number>();
  for (const p of payments ?? []) {
    pagadoPorTx.set(
      p.transaction_id,
      (pagadoPorTx.get(p.transaction_id) ?? 0) + (Number(p.amount) || 0)
    );
  }
  let porCobrar = 0;
  let porPagar = 0;
  let nCobrar = 0;
  let nPagar = 0;
  for (const t of tx) {
    const saldo = (Number(t.total) || 0) - (pagadoPorTx.get(t.id) ?? 0);
    if (saldo <= 0.01) continue;
    if (t.type === "income") {
      porCobrar += saldo;
      nCobrar += 1;
    } else {
      porPagar += saldo;
      nPagar += 1;
    }
  }

  // Inventario: unidades y valor a costo. Lo que está por debajo del
  // mínimo ya no se calcula acá — desde la migración 0041 existe
  // products.min_stock y eso genera una alerta, que aparece en el
  // widget de arriba.
  const stock = (inventoryRows ?? []) as any[];
  let unidades = 0;
  let valorInventario = 0;
  for (const row of stock) {
    const qty = Number(row.quantity) || 0;
    const prod = Array.isArray(row.products) ? row.products[0] : row.products;
    unidades += qty;
    valorInventario += qty * (Number(prod?.cost) || 0);
  }
  const stockMax = Math.max(...stock.map((s) => Number(s.quantity) || 0), 1);

  const kpi = (label: string, valor: string, hint?: string, tono?: "profit" | "loss") => (
    <div className="relative z-10">
      <div className="label">{label}</div>
      <div
        className="kpi mt-1"
        style={{
          color:
            tono === "profit"
              ? "var(--profit)"
              : tono === "loss"
                ? "var(--spark)"
                : undefined,
        }}
      >
        {valor}
      </div>
      {hint && <p className="row-s mt-1">{hint}</p>}
    </div>
  );

  const vacio = (texto: string) => (
    <p className="relative z-10 py-3 text-sm" style={{ color: "var(--ink-3)" }}>
      {texto}
    </p>
  );

  // Las críticas y altas primero: son las que justifican interrumpir.
  const RANGO: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
  const alertasOrdenadas = [...((alertas ?? []) as any[])].sort(
    (a, b) => (RANGO[b.priority] ?? 0) - (RANGO[a.priority] ?? 0)
  );
  const urgentes = alertasOrdenadas.filter((a) =>
    ["critical", "high"].includes(a.priority)
  ).length;

  const widgets: BoardItem[] = [
    {
      id: "alertas",
      title: urgentes > 0 ? `Alertas · ${urgentes} urgente${urgentes === 1 ? "" : "s"}` : "Alertas",
      icon: "alert",
      span: 12,
      href: `/dashboard/org/${params.id}/alerts`,
      node:
        alertasOrdenadas.length === 0 ? (
          vacio("Nada que requiera tu atención ahora mismo.")
        ) : (
          <div className="rows relative z-10">
            {alertasOrdenadas.slice(0, 4).map((a) => (
              <div key={a.id} className="row">
                <div className="row-main">
                  <div className="row-t">{a.message}</div>
                </div>
                <div
                  className="row-v"
                  style={{
                    color: ["critical", "high"].includes(a.priority)
                      ? "var(--spark)"
                      : a.priority === "medium"
                        ? "var(--amber)"
                        : "var(--ink-3)",
                  }}
                >
                  {a.priority === "critical"
                    ? "Crítica"
                    : a.priority === "high"
                      ? "Alta"
                      : a.priority === "medium"
                        ? "Media"
                        : "Baja"}
                </div>
              </div>
            ))}
            {alertasOrdenadas.length > 4 && (
              <p className="row-s pt-1">
                y {alertasOrdenadas.length - 4} más
              </p>
            )}
          </div>
        ),
    },
    {
      id: "pulso",
      href: `/dashboard/org/${params.id}/transactions`,
      title: "Pulso del mes",
      icon: "core",
      span: 6,
      node: hayDatos ? (
        <div className="relative z-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {kpi("Ingresos", fmt(ingresosMes), undefined, "profit")}
          {kpi("Egresos", fmt(egresosMes), undefined, "loss")}
          {kpi(
            "Utilidad",
            fmt(utilidadMes),
            undefined,
            utilidadMes >= 0 ? "profit" : "loss"
          )}
        </div>
      ) : (
        vacio(
          "Todavía no hay transacciones cargadas. Apenas registres la primera vas a ver ingresos, egresos y utilidad acá."
        )
      ),
    },
    {
      id: "tendencia",
      href: `/dashboard/org/${params.id}/reports`,
      title: "Ingresos vs. egresos · 6 meses",
      icon: "trend",
      span: 6,
      node: <TrendChart data={ultimos6} currency={moneda} />,
    },
    {
      id: "caja",
      href: `/dashboard/org/${params.id}/transactions`,
      title: "Caja",
      icon: "flow",
      span: 4,
      node: kpi("Estimada", fmt(caja), "Ingresos − egresos históricos"),
    },
    {
      id: "cobrar",
      href: `/dashboard/org/${params.id}/transactions`,
      title: "Cuentas por cobrar",
      icon: "alert",
      span: 4,
      node: kpi(
        "Pendiente",
        fmt(porCobrar),
        `${nCobrar} movimiento${nCobrar === 1 ? "" : "s"} sin cobrar`
      ),
    },
    {
      id: "pagar",
      href: `/dashboard/org/${params.id}/transactions`,
      title: "Cuentas por pagar",
      icon: "truck",
      span: 4,
      node: kpi(
        "Pendiente",
        fmt(porPagar),
        `${nPagar} movimiento${nPagar === 1 ? "" : "s"} sin pagar`,
        porPagar > 0 ? "loss" : undefined
      ),
    },
    {
      id: "inventario",
      href: `/dashboard/org/${params.id}/inventory`,
      title: "Inventario",
      icon: "layers",
      span: 6,
      node:
        stock.length === 0 ? (
          vacio("Todavía no hay inventario cargado.")
        ) : (
          <div className="relative z-10">
            {kpi(
              "Valor a costo",
              fmt(valorInventario),
              `${stock.length} producto${stock.length === 1 ? "" : "s"} · ${unidades} unidades`
            )}
            <div className="rows mt-3">
              {stock.slice(0, 4).map((s, i) => {
                const q = Number(s.quantity) || 0;
                const prod = Array.isArray(s.products) ? s.products[0] : s.products;
                return (
                  <div key={`${prod?.name}-${i}`} className="row">
                    <div className="row-main">
                      <div className="row-t">{prod?.name ?? "—"}</div>
                      <div className="bar">
                        <i style={{ width: `${Math.max((q / stockMax) * 100, 4)}%` }} />
                      </div>
                    </div>
                    <div className="row-v">{q}</div>
                  </div>
                );
              })}
            </div>
          </div>
        ),
    },
    {
      id: "equipo",
      title: "Equipo",
      icon: "users",
      span: 6,
      // Sólo lectura: administrar el equipo (sumar, sacar, roles,
      // sedes) es configuración y vive en Configuración → Equipo. Acá
      // queda el vistazo — quiénes son y con qué rol — que es lo que
      // se mira a diario desde el Núcleo.
      href: `/dashboard/org/${params.id}/settings/team`,
      node: (
        <div className="rows relative z-10">
          {(members ?? []).map((m: any) => (
            <div key={m.id} className="row">
              <div className="row-main">
                <div className="row-t">
                  {m.profiles?.full_name ||
                    m.profiles?.email ||
                    "Miembro sin perfil visible"}
                </div>
                {m.agent_code && <div className="row-s">{m.agent_code}</div>}
              </div>
              <div className="row-v cool">{m.role}</div>
            </div>
          ))}
        </div>
      ),
    },
  ];

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="nucleo" email={user.email} deniedViews={deniedViews}>
      {/* Núcleo y Consola muestran los mismos hechos con distinto grano:
          acá el cuánto, allá el quién y qué hacer. La regla ya estaba en
          el diseño; sin enunciarla, las dos pantallas parecían repetidas. */}
      <PageHead title="NÚCLEO" description="Cómo viene tu negocio, en números." />
      <ErrorBanner message={searchParams.error} />
      <Board items={widgets} storageKey={`nucleo.board.${params.id}`} />
    </OrgShell>
  );
}
