import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { recordMovement } from "./actions";

export default async function InventoryPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "inventory");

  const [{ data: inventory }, { data: products }, { data: locations }] = await Promise.all([
    supabase
      .from("inventory")
      .select("id, quantity, location_id, products(name), locations(name)")
      .eq("organization_id", params.id)
      .order("quantity", { ascending: true }),
    supabase.from("products").select("id, name").eq("organization_id", params.id),
    // Paso 27: si la organización no tiene ninguna sede cargada, el
    // selector no aparece y todo sigue funcionando exactamente igual
    // que antes de este paso.
    supabase.from("locations").select("id, name").eq("organization_id", params.id),
  ]);

  const filas = (inventory ?? []) as any[];
  const tieneSedes = (locations?.length ?? 0) > 0;
  // La barra es relativa al stock más alto: sin una columna de mínimo
  // en `products` no hay umbral real contra el cual comparar.
  const max = Math.max(...filas.map((i) => Number(i.quantity ?? 0)), 1);

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="inventory" email={user.email} deniedViews={deniedViews}>
      <PageHead title="INVENTARIO" description="Cuánto tenés de cada cosa." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${filas.length} productos con stock`} icon="layers">
          {filas.length > 0 ? (
            <div className="rows">
              {filas.map((i) => {
                const q = Number(i.quantity ?? 0);
                return (
                  <div key={i.id} className="row">
                    <div className="row-main">
                      <div className="row-t">{i.products?.name ?? "—"}</div>
                      {tieneSedes && (
                        <div className="row-s">{i.locations?.name ?? "Sin sede"}</div>
                      )}
                      <div className={`bar ${q / max < 0.25 ? "bar-crit" : ""}`}>
                        <i style={{ width: `${Math.max((q / max) * 100, 4)}%` }} />
                      </div>
                    </div>
                    <div className={`row-v ${q / max < 0.25 ? "neg" : "pos"}`}>{q}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty>Sin stock registrado. Cargá un movimiento de entrada para empezar.</Empty>
          )}
        </Panel>

        <Panel title="Registrar movimiento" icon="flow">
          <form action={recordMovement.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field
              label="Producto"
              name="product_id"
              required
              options={[
                { value: "", label: "— elegí un producto —" },
                ...(products ?? []).map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
            {tieneSedes && (
              <Field
                label="Sede"
                name="location_id"
                required
                options={[
                  { value: "", label: "— elegí una sede —" },
                  ...(locations ?? []).map((l) => ({ value: l.id, label: l.name })),
                ]}
              />
            )}
            <Field
              label="Tipo"
              name="movement_type"
              options={[
                { value: "in", label: "Entrada" },
                { value: "out", label: "Salida" },
                { value: "adjustment", label: "Ajuste (fija el stock exacto)" },
              ]}
            />
            <Field label="Cantidad" name="quantity" type="number" step="0.01" required placeholder="0" />
            <Field label="Notas" name="notes" placeholder="Compra a Distribuidora Sur" />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Registrar movimiento</button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
