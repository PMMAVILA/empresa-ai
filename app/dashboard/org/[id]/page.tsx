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
    searchParams: Promise<{ error?: string; sede?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "nucleo");

  // Bloque E: el Núcleo se puede mirar entero o sede por sede. Null es
  // la vista macro, que es la que se abre por defecto.
  const sede = searchParams.sede || null;

  const hoy = new Date();
  const finDeMes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(
    hoy.getDate()
  ).padStart(2, "0")}`;
  const inicioDeMes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-01`;

  // Los agregados salen de la base (migraciones 0048 y 0049). Antes
  // esta pantalla se traía la tabla de transacciones entera y sumaba
  // acá: con un trimestre de ventas de dos sedes eso es más de mil
  // filas en cada carga del inicio, y crece para siempre.
  const [
    { data: resumenMes },
    { data: resumenTotal },
    { data: porMes },
    { data: cuentas },
    { data: monedas },
    { data: inventoryRows },
    { data: members },
    { data: alertas },
    { data: locations },
  ] = await Promise.all([
    supabase.rpc("reporte_resumen", {
      org_id: params.id,
      p_desde: inicioDeMes,
      p_hasta: finDeMes,
      p_location_id: sede,
    }),
    supabase.rpc("reporte_resumen", {
      org_id: params.id,
      p_desde: "1900-01-01",
      p_hasta: "2999-12-31",
      p_location_id: sede,
    }),
    supabase.rpc("reporte_por_mes", { org_id: params.id, p_meses: 6, p_location_id: sede }),
    supabase.rpc("reporte_cuentas", { org_id: params.id, p_location_id: sede }),
    // Sólo para saber en qué moneda se muestra: alcanza con una
    // muestra de los movimientos recientes.
    supabase
      .from("transactions")
      .select("currency")
      .eq("organization_id", params.id)
      .order("transaction_date", { ascending: false })
      .limit(200),
    // El stock también se separa por sede desde el Paso 27, así que
    // mirar una sede y ver el inventario de las dos sería mentir.
    (sede
      ? supabase
          .from("inventory")
          .select("quantity, products(name, cost)")
          .eq("organization_id", params.id)
          .eq("location_id", sede)
      : supabase
          .from("inventory")
          .select("quantity, products(name, cost)")
          .eq("organization_id", params.id)
    ).order("quantity", { ascending: true }),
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
    supabase.from("locations").select("id, name").eq("organization_id", params.id).order("name"),
  ]);

  const fila = <T,>(d: T[] | T | null): T | null => (Array.isArray(d) ? (d[0] ?? null) : d);
  const n = (v: unknown) => Number(v ?? 0);

  const mes = fila(resumenMes) as Record<string, unknown> | null;
  const total = fila(resumenTotal) as Record<string, unknown> | null;
  const ctas = fila(cuentas) as Record<string, unknown> | null;

  const moneda = monedaComun((monedas ?? []) as { currency?: string | null }[]);
  const fmt = (v: number) => money(v, moneda);

  const ingresosMes = n(mes?.ingresos);
  const egresosMes = n(mes?.egresos);
  const utilidadMes = n(mes?.utilidad);
  const caja = n(total?.utilidad);
  const hayDatos = n(total?.movimientos) > 0;

  const ultimos6 = ((porMes ?? []) as { mes: string; ingresos: string; egresos: string }[]).map(
    (m) => ({
      // `mes` viene como YYYY-MM-01; el mes se saca de la cadena y no
      // con `new Date`, que interpreta UTC y en Perú devuelve el mes
      // anterior para todos los días 1.
      label: MESES[Number(m.mes.slice(5, 7)) - 1],
      income: Number(m.ingresos),
      expense: Number(m.egresos),
    })
  );

  const sedes = (locations ?? []) as { id: string; name: string }[];

  const porCobrar = n(ctas?.por_cobrar);
  const nCobrar = n(ctas?.n_cobrar);
  const porPagar = n(ctas?.por_pagar);
  const nPagar = n(ctas?.n_pagar);

  // Inventario: unidades y valor a costo. Lo que está por debajo del
  // mínimo ya no se calcula acá — desde la migración 0041a existe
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
      <PageHead
        title="NÚCLEO"
        description={
          sede
            ? `Cómo viene ${sedes.find((l) => l.id === sede)?.name ?? "esta sede"}, en números.`
            : "Cómo viene tu negocio, en números."
        }
      />
      <ErrorBanner message={searchParams.error} />

      {/* Bloque E: el mismo tablero, macro o por sede. Es un form GET
          para que la sede elegida quede en la URL — así el tablero de
          una sede se puede compartir o dejar fijo en una pestaña. */}
      {sedes.length > 0 && (
        <form method="get" className="mb-4 flex flex-wrap items-end gap-3 relative z-10">
          <div className="flex flex-col gap-1.5">
            <label className="label" htmlFor="f-sede">
              Ver
            </label>
            <select id="f-sede" name="sede" defaultValue={sede ?? ""}>
              <option value="">Todo el negocio</option>
              {sedes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-hud">
            Aplicar
          </button>
        </form>
      )}

      <Board items={widgets} storageKey={`nucleo.board.${params.id}`} />
    </OrgShell>
  );
}
