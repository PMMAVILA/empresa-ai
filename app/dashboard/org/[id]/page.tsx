import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { addMember } from "./actions";
import { DashboardKpiCard } from "@/components/DashboardKpiCard";
import { TrendChart } from "@/components/TrendChart";

const ROLES = ["owner", "admin", "manager", "accountant", "employee", "viewer"];

export default async function OrgMembersPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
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

  const { data: members } = await supabase
    .from("organization_members")
    .select("id, role, user_id, profiles(email, full_name)")
    .eq("organization_id", params.id);

  const isAdmin = members?.some(
    (m: any) => m.user_id === user.sub && ["owner", "admin"].includes(m.role)
  );

  // Paso 17 (Dashboard, sección 11 de la spec): agregados de
  // transacciones. Volumen chico (negocio real recién empezando) —
  // se trae todo y se agrega acá en vez de sumar una RPC/migración
  // solo para esto.
  const { data: allTx } = await supabase
    .from("transactions")
    .select("id, type, total, transaction_date")
    .eq("organization_id", params.id);

  const now = new Date();
  const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthly = new Map<string, { income: number; expense: number }>();
  let incomeMonth = 0;
  let expenseMonth = 0;
  let incomeAll = 0;
  let expenseAll = 0;

  for (const tx of allTx ?? []) {
    const total = Number(tx.total) || 0;
    const key = (tx.transaction_date as string).slice(0, 7);
    const bucket = monthly.get(key) ?? { income: 0, expense: 0 };
    if (tx.type === "income") {
      bucket.income += total;
      incomeAll += total;
      if (key === thisMonthKey) incomeMonth += total;
    } else {
      bucket.expense += total;
      expenseAll += total;
      if (key === thisMonthKey) expenseMonth += total;
    }
    monthly.set(key, bucket);
  }

  const utilidadMonth = incomeMonth - expenseMonth;
  const caja = incomeAll - expenseAll;
  const hasAnyData = (allTx?.length ?? 0) > 0;

  const MONTH_LABELS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const last6Months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const bucket = monthly.get(key) ?? { income: 0, expense: 0 };
    return { label: MONTH_LABELS[d.getMonth()], income: bucket.income, expense: bucket.expense };
  });

  const fmt = (n: number) =>
    new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);

  // Paso 18 (Widgets): cuentas por cobrar/pagar — transacciones con
  // saldo pendiente (total menos lo ya pagado en `payments`). Mismo
  // criterio que arriba: se trae todo y se agrega acá, sin RPC nueva.
  const { data: payments } = await supabase
    .from("payments")
    .select("transaction_id, amount")
    .eq("organization_id", params.id);

  const paidByTx = new Map<string, number>();
  for (const p of payments ?? []) {
    paidByTx.set(p.transaction_id, (paidByTx.get(p.transaction_id) ?? 0) + (Number(p.amount) || 0));
  }

  let cuentasPorCobrar = 0;
  let cuentasPorPagar = 0;
  let pendientesCobrar = 0;
  let pendientesPagar = 0;
  for (const tx of allTx ?? []) {
    const total = Number(tx.total) || 0;
    const paid = paidByTx.get(tx.id) ?? 0;
    const unpaid = total - paid;
    if (unpaid > 0.01) {
      if (tx.type === "income") {
        cuentasPorCobrar += unpaid;
        pendientesCobrar += 1;
      } else {
        cuentasPorPagar += unpaid;
        pendientesPagar += 1;
      }
    }
  }

  // Paso 18 (Widgets): inventario — unidades y valor a costo. Sin
  // umbral de "stock bajo": no existe ese campo en `products` todavía
  // (no hay que inventar un número arbitrario para eso).
  const { data: inventoryRows } = await supabase
    .from("inventory")
    .select("quantity, products(cost)")
    .eq("organization_id", params.id);

  let inventoryUnits = 0;
  let inventoryValue = 0;
  const inventorySkus = inventoryRows?.length ?? 0;
  for (const row of inventoryRows ?? []) {
    const qty = Number(row.quantity) || 0;
    const productsField = row.products as unknown;
    const product = Array.isArray(productsField) ? productsField[0] : productsField;
    const cost = Number((product as { cost: number | null } | null)?.cost) || 0;
    inventoryUnits += qty;
    inventoryValue += qty * cost;
  }

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href="/dashboard" className="text-xs underline text-gray-500">
          ← Mis organizaciones
        </Link>
        <h1 className="text-xl font-semibold">{org.name}</h1>
      </div>

      <div className="w-full max-w-3xl flex flex-col gap-4">
        {hasAnyData ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <DashboardKpiCard label="Ingresos (mes)" value={fmt(incomeMonth)} index={0} tone="profit" />
              <DashboardKpiCard label="Egresos (mes)" value={fmt(expenseMonth)} index={1} tone="loss" />
              <DashboardKpiCard
                label="Utilidad (mes)"
                value={fmt(utilidadMonth)}
                index={2}
                tone={utilidadMonth >= 0 ? "profit" : "loss"}
              />
              <DashboardKpiCard
                label="Caja"
                value={fmt(caja)}
                index={3}
                hint="Estimada: ingresos − egresos históricos"
              />
            </div>
            <div className="border rounded-lg p-4">
              <h2 className="text-xs text-gray-500 mb-3">Ingresos vs. egresos — últimos 6 meses</h2>
              <TrendChart data={last6Months} />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <DashboardKpiCard
                label="Inventario"
                value={fmt(inventoryValue)}
                index={4}
                hint={`${inventorySkus} producto${inventorySkus === 1 ? "" : "s"} · ${inventoryUnits} unidades`}
              />
              <DashboardKpiCard
                label="Cuentas por cobrar"
                value={fmt(cuentasPorCobrar)}
                index={5}
                hint={`${pendientesCobrar} movimiento${pendientesCobrar === 1 ? "" : "s"} pendiente${pendientesCobrar === 1 ? "" : "s"}`}
              />
              <DashboardKpiCard
                label="Cuentas por pagar"
                value={fmt(cuentasPorPagar)}
                index={6}
                tone={cuentasPorPagar > 0 ? "loss" : "default"}
                hint={`${pendientesPagar} movimiento${pendientesPagar === 1 ? "" : "s"} pendiente${pendientesPagar === 1 ? "" : "s"}`}
              />
            </div>
          </>
        ) : (
          <div className="border rounded-lg p-6 text-center text-sm text-gray-500">
            Todavía no hay transacciones cargadas — el dashboard va a
            mostrar ingresos, egresos y utilidad apenas registres la
            primera.
          </div>
        )}
      </div>

      <div className="flex gap-4 text-sm">
        <Link href={`/dashboard/org/${params.id}/chat`} className="underline">
          Hablar con el asistente
        </Link>
        <Link href={`/dashboard/org/${params.id}/customers`} className="underline">
          Clientes
        </Link>
        <Link href={`/dashboard/org/${params.id}/suppliers`} className="underline">
          Proveedores
        </Link>
        <Link href={`/dashboard/org/${params.id}/products`} className="underline">
          Productos
        </Link>
        <Link href={`/dashboard/org/${params.id}/transactions`} className="underline">
          Transacciones
        </Link>
        <Link href={`/dashboard/org/${params.id}/inventory`} className="underline">
          Inventario
        </Link>
        <Link href={`/dashboard/org/${params.id}/reports`} className="underline">
          Reportes
        </Link>
        <Link href={`/dashboard/org/${params.id}/alerts`} className="underline">
          Alertas
        </Link>
        <Link href={`/dashboard/org/${params.id}/tasks`} className="underline">
          Tareas
        </Link>
        <Link href={`/dashboard/org/${params.id}/preferences`} className="underline">
          Preferencias
        </Link>
        <Link href={`/dashboard/org/${params.id}/documents`} className="underline">
          Documentos
        </Link>
        <Link href={`/dashboard/org/${params.id}/photos`} className="underline">
          Fotos
        </Link>
        <Link href={`/dashboard/org/${params.id}/audit`} className="underline">
          Auditoría
        </Link>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-gray-500">Miembros</h2>
        <ul className="flex flex-col gap-2">
          {members?.map((m: any) => (
            <li
              key={m.id}
              className="border rounded px-3 py-2 flex justify-between items-center text-sm"
            >
              <span>{m.profiles?.full_name || m.profiles?.email}</span>
              <span className="text-gray-500">{m.role}</span>
            </li>
          ))}
        </ul>

        {isAdmin && (
          <form
            action={addMember.bind(null, params.id)}
            className="flex flex-col gap-2 border-t pt-3 mt-2"
          >
            <input
              name="email"
              type="email"
              placeholder="Email (debe tener cuenta ya creada)"
              required
              className="border rounded px-3 py-2 text-sm"
            />
            <select name="role" className="border rounded px-3 py-2 text-sm">
              {ROLES.filter((r) => r !== "owner").map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="bg-black text-white rounded px-3 py-2 text-sm"
            >
              Agregar miembro
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
