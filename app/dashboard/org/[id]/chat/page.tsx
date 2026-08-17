import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import OrgShell from "@/components/OrgShell";
import Sparkline from "@/components/Sparkline";
import { Icon } from "@/components/Icon";
import type { BoardItem } from "@/components/Board";
import { money, monedaComun } from "@/lib/money";
import ConsolaLayout from "./ConsolaLayout";

const VENTANA_DIAS = 30;

const diaISO = (d: Date) => d.toISOString().slice(0, 10);

/** Saldo sin cubrir de una transacción: total menos lo ya pagado. */
function saldo(t: any) {
  const pagado = (t.payments ?? []).reduce(
    (a: number, p: any) => a + Number(p.amount ?? 0),
    0
  );
  return Number(t.total ?? 0) - pagado;
}

export default async function ChatPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("id, name")
    .eq("id", params.id)
    .single();

  if (!org) {
    redirect("/dashboard");
  }

  const desde = new Date();
  desde.setDate(desde.getDate() - (VENTANA_DIAS - 1));
  const desdeISO = diaISO(desde);

  const [{ data: movimientos }, { data: stock }] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        "id, type, transaction_date, total, currency, description, customers(name), suppliers(name), payments(amount)"
      )
      .eq("organization_id", params.id)
      .gte("transaction_date", desdeISO)
      .order("transaction_date", { ascending: false }),
    supabase
      .from("inventory")
      .select("id, quantity, products(name)")
      .eq("organization_id", params.id)
      .order("quantity", { ascending: true })
      .limit(4),
  ]);

  const tx = (movimientos ?? []) as any[];
  const stockRows = (stock ?? []) as any[];

  // ── Señales reales, derivadas de lo que hay en la base ───────
  const porCobrar = tx
    .filter((t) => t.type === "income" && saldo(t) > 0)
    .sort((a, b) => saldo(b) - saldo(a))
    .slice(0, 3);
  const porPagar = tx
    .filter((t) => t.type === "expense" && saldo(t) > 0)
    .sort((a, b) => saldo(b) - saldo(a))
    .slice(0, 3);

  const ingresos = tx
    .filter((t) => t.type === "income")
    .reduce((a, t) => a + Number(t.total ?? 0), 0);
  const egresos = tx
    .filter((t) => t.type === "expense")
    .reduce((a, t) => a + Number(t.total ?? 0), 0);
  const neto = ingresos - egresos;
  const margen = ingresos > 0 ? (neto / ingresos) * 100 : null;
  const moneda = monedaComun(tx);

  const porDia = new Map<string, number>();
  for (let i = 0; i < VENTANA_DIAS; i++) {
    const d = new Date(desde);
    d.setDate(desde.getDate() + i);
    porDia.set(diaISO(d), 0);
  }
  for (const t of tx) {
    const dia = String(t.transaction_date).slice(0, 10);
    if (!porDia.has(dia)) continue;
    porDia.set(
      dia,
      porDia.get(dia)! + (t.type === "income" ? 1 : -1) * Number(t.total ?? 0)
    );
  }
  let acum = 0;
  const serie = [...porDia.values()].map((v) => (acum += v));

  const topCliente = [...
    tx
      .filter((t) => t.type === "income" && t.customers?.name)
      .reduce((m, t) => {
        const k = t.customers.name as string;
        m.set(k, (m.get(k) ?? 0) + Number(t.total ?? 0));
        return m;
      }, new Map<string, number>())
  ].sort((a, b) => b[1] - a[1])[0];

  const nombre = (t: any) =>
    t.customers?.name ?? t.suppliers?.name ?? t.description ?? "Sin referencia";

  // ── Columna izquierda: lo que pide acción ────────────────────
  const pendientes: BoardItem[] = [];

  if (porCobrar.length) {
    pendientes.push({
      id: "cobrar",
      title: "Por cobrar",
      icon: "alert",
      node: (
        <div className="relative z-10">
          <div className="rows">
            {porCobrar.map((t) => (
              <div key={t.id} className="row">
                <div className="row-main">
                  <div className="row-t">{nombre(t)}</div>
                  <div className="row-s">{t.transaction_date}</div>
                </div>
                <div className="row-v neg">{money(saldo(t), t.currency)}</div>
              </div>
            ))}
          </div>
          <Link
            href={`/dashboard/org/${params.id}/transactions`}
            className="btn-hud mt-3 w-full no-underline"
          >
            Ver transacciones
          </Link>
        </div>
      ),
    });
  }

  if (porPagar.length) {
    pendientes.push({
      id: "pagar",
      title: "Por pagar",
      icon: "truck",
      node: (
        <div className="rows relative z-10">
          {porPagar.map((t) => (
            <div key={t.id} className="row">
              <div className="row-main">
                <div className="row-t">{nombre(t)}</div>
                <div className="row-s">{t.transaction_date}</div>
              </div>
              <div className="row-v neg">{money(saldo(t), t.currency)}</div>
            </div>
          ))}
        </div>
      ),
    });
  }

  if (stockRows.length) {
    const max = Math.max(...stockRows.map((s) => Number(s.quantity ?? 0)), 1);
    pendientes.push({
      id: "reponer",
      title: "Stock más bajo",
      icon: "layers",
      node: (
        <div className="relative z-10">
          <div className="rows">
            {stockRows.map((s) => {
              const q = Number(s.quantity ?? 0);
              return (
                <div key={s.id} className="row">
                  <div className="row-main">
                    <div className="row-t">{s.products?.name ?? "—"}</div>
                    <div className="bar bar-crit">
                      <i style={{ width: `${Math.max((q / max) * 100, 4)}%` }} />
                    </div>
                  </div>
                  <div className="row-v neg">{q}</div>
                </div>
              );
            })}
          </div>
          <Link
            href={`/dashboard/org/${params.id}/inventory`}
            className="btn-hud mt-3 w-full no-underline"
          >
            Ver inventario
          </Link>
        </div>
      ),
    });
  }

  // ── Columna derecha: cómo viene el negocio ───────────────────
  const analisis: BoardItem[] = [];

  if (tx.length) {
    analisis.push(
      {
        id: "margen",
        title: `Margen · ${VENTANA_DIAS} días`,
        icon: "trend",
        node: (
          <div className="relative z-10">
            <div className="kpi">
              {margen === null ? "—" : `${margen.toFixed(1).replace(".", ",")}%`}
            </div>
            <span className={`delta ${neto >= 0 ? "delta-up" : "delta-down"}`}>
              <Icon name={neto >= 0 ? "up" : "down"} size={12} />
              {money(neto, moneda)}
            </span>
            {margen === null && <p className="row-s mt-1">Sin ingresos en la ventana.</p>}
          </div>
        ),
      },
      {
        id: "flujo",
        title: "Flujo de caja",
        icon: "flow",
        node: (
          <Sparkline
            values={serie}
            height={70}
            label={`Saldo acumulado de los últimos ${VENTANA_DIAS} días: de ${money(
              serie[0] ?? 0,
              moneda
            )} a ${money(serie[serie.length - 1] ?? 0, moneda)}.`}
          />
        ),
      }
    );
  }

  if (topCliente) {
    analisis.push({
      id: "top",
      title: "Mejor cliente",
      icon: "users",
      node: (
        <div className="relative z-10">
          <div className="row-t">{topCliente[0]}</div>
          <div className="kpi mt-1">{money(topCliente[1], moneda)}</div>
          <p className="row-s mt-1">en los últimos {VENTANA_DIAS} días</p>
        </div>
      ),
    });
  }

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="consola"
      email={user.email}
    >
      <div className="mb-5">
        <h1 className="stage-title">CONSOLA</h1>
        <p className="mt-1.5 text-sm" style={{ color: "var(--ink-2)" }}>
          Hablale o escribile. Ve las mismas tablas que vos.
        </p>
      </div>

      <ConsolaLayout
        orgId={params.id}
        pendientes={pendientes}
        analisis={analisis}
      />
    </OrgShell>
  );
}
