import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Board, { type BoardItem } from "@/components/Board";
import { TrendChart } from "@/components/TrendChart";
import { Icon } from "@/components/Icon";
import { PageHead, ErrorBanner } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { money, monedaComun } from "@/lib/money";
import { addMember, removeMember, leaveAsAdmin } from "./actions";

const ROLES = ["admin", "manager", "accountant", "employee", "viewer"];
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
    { data: locations },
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
    // Control maestro Parte C: el código de agente se segmenta por
    // sede — el selector solo aparece si la organización tiene
    // alguna cargada (mismo fetch que ya usa transactions/page.tsx).
    supabase.from("locations").select("id, name").eq("organization_id", params.id),
  ]);

  // Si quien mira es control maestro y está en el equipo (se unió
  // desde /admin como viewer transparente), se le ofrece "Salir".
  const { data: isPlatformAdmin } = await supabase.rpc("am_i_platform_admin");
  const isAdminVisiting =
    !!isPlatformAdmin && (members ?? []).some((m: any) => m.user_id === user.sub);

  const tx = (allTx ?? []) as any[];
  const moneda = monedaComun(tx);
  const fmt = (n: number) => money(n, moneda);
  const isAdmin = (members ?? []).some(
    (m: any) => m.user_id === user.sub && ["owner", "admin"].includes(m.role)
  );
  // Pedido explícito del usuario: dueño/a y manager pueden sacar
  // gente de su propio equipo (no cualquier "admin").
  const canRemoveMembers = (members ?? []).some(
    (m: any) => m.user_id === user.sub && ["owner", "manager"].includes(m.role)
  );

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

  // Inventario: unidades y valor a costo. Sin umbral de "stock bajo":
  // no existe ese campo en `products` todavía (no hay que inventar un
  // número arbitrario para eso).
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

  const widgets: BoardItem[] = [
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
      node: (
        <div className="relative z-10">
          <div className="rows">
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
                {canRemoveMembers && (
                  <DeleteButton
                    action={removeMember.bind(null, params.id, m.user_id)}
                    confirmText={`¿Sacar a ${m.profiles?.full_name || m.profiles?.email || "esta persona"} del equipo?`}
                    label="Sacar"
                    compact
                  />
                )}
              </div>
            ))}
          </div>

          {isAdmin && (
            <form
              action={addMember.bind(null, params.id)}
              className="mt-4 flex flex-col gap-2 border-t pt-4"
            >
              <label className="label" htmlFor="member-email">
                Sumar a alguien que ya tenga cuenta
              </label>
              <input
                id="member-email"
                name="email"
                type="email"
                placeholder="persona@empresa.com"
                required
                autoComplete="email"
                className="min-h-[44px] text-sm"
              />
              <select name="role" className="min-h-[44px] text-sm" aria-label="Rol">
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {(locations ?? []).length > 0 && (
                <select name="location_id" className="min-h-[44px] text-sm" aria-label="Sede" defaultValue="">
                  <option value="">Sin sede asignada</option>
                  {(locations ?? []).map((l: any) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="submit" className="btn-hud btn-hud-primary">
                <Icon name="users" size={15} />
                Agregar
              </button>
            </form>
          )}

          {isAdminVisiting && (
            <form action={leaveAsAdmin.bind(null, params.id)} className="mt-4 border-t pt-4">
              <button type="submit" className="btn-hud w-full">
                Salir (estaba viendo por dentro como control maestro)
              </button>
            </form>
          )}
        </div>
      ),
    },
  ];

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="nucleo" email={user.email} deniedViews={deniedViews}>
      <PageHead title="NÚCLEO" description="Todo tu negocio, en un solo pulso." />
      <ErrorBanner message={searchParams.error} />
      <Board items={widgets} storageKey={`nucleo.board.${params.id}`} />
    </OrgShell>
  );
}
