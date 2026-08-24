import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { money } from "@/lib/money";
import { numeroFormateado, TIPOS_COMPROBANTE } from "@/lib/facturacion/documento";
import NuevaVenta from "./NuevaVenta";
import { crearSerie } from "./actions";

const ESTADO: Record<string, { label: string; color?: string }> = {
  no_aplica: { label: "Interno" },
  pendiente: { label: "Pendiente de envío", color: "var(--amber)" },
  enviando: { label: "Enviando…", color: "var(--amber)" },
  aceptado: { label: "Aceptado por SUNAT", color: "var(--profit)" },
  rechazado: { label: "Rechazado", color: "var(--spark)" },
  anulado: { label: "Anulado", color: "var(--spark)" },
};

export default async function VentasPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; tab?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "ventas");

  const enSeries = searchParams.tab === "series";

  const [{ data: productos }, { data: locations }, { data: series }, { data: comprobantes }] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, name, price")
        .eq("organization_id", params.id)
        .order("name")
        .limit(300),
      supabase.from("locations").select("id, name").eq("organization_id", params.id).order("name"),
      supabase
        .from("document_series")
        .select("id, serie, document_type, correlativo, activa, locations(name)")
        .eq("organization_id", params.id)
        .eq("activa", true)
        .order("serie"),
      supabase
        .from("transactions")
        .select(
          "id, transaction_date, total, currency, document_type, document_series, document_number, customer_name, customer_doc_number, emision_estado"
        )
        .eq("organization_id", params.id)
        .eq("type", "income")
        .not("document_series", "is", null)
        .order("transaction_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

  const emitidos = (comprobantes ?? []) as Array<{
    id: string;
    transaction_date: string;
    total: number | null;
    currency: string | null;
    document_type: string;
    document_series: string;
    document_number: number;
    customer_name: string | null;
    customer_doc_number: string | null;
    emision_estado: string;
  }>;

  const pendientes = emitidos.filter((c) =>
    ["pendiente", "rechazado"].includes(c.emision_estado)
  ).length;

  const listaSeries = (series ?? []) as Array<{
    id: string;
    serie: string;
    document_type: string;
    correlativo: number;
    locations: { name: string }[] | { name: string } | null;
  }>;

  const tabs = (
    <div className="tabs relative z-10 mb-4">
      <Link
        href={`/dashboard/org/${params.id}/ventas`}
        className="tab no-underline"
        aria-current={enSeries ? undefined : "page"}
      >
        Vender
      </Link>
      <Link
        href={`/dashboard/org/${params.id}/ventas?tab=series`}
        className="tab no-underline"
        aria-current={enSeries ? "page" : undefined}
      >
        Series
      </Link>
    </div>
  );

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="ventas"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="VENTAS"
        description="El mostrador: se elige el comprobante primero, porque es lo que decide qué datos hacen falta. El DNI y el RUC traen el nombre solos."
      />
      <ErrorBanner message={searchParams.error} />
      {tabs}

      {enSeries ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title={`${listaSeries.length} series`} icon="file">
            {listaSeries.length > 0 ? (
              <div className="rows">
                {listaSeries.map((s) => {
                  const sede = Array.isArray(s.locations) ? s.locations[0] : s.locations;
                  const def = TIPOS_COMPROBANTE.find((t) => t.valor === s.document_type);
                  return (
                    <div key={s.id} className="row">
                      <div className="row-main">
                        <div className="row-t">{s.serie}</div>
                        <div className="row-s">
                          {def?.label ?? s.document_type}
                          {sede ? ` · ${sede.name}` : ""}
                          {` · emitidos ${s.correlativo}`}
                        </div>
                      </div>
                      <div className="row-v">
                        próximo {String(s.correlativo + 1).padStart(8, "0")}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty>
                Todavía no hay series. Sin una serie no se puede emitir: es el
                prefijo del número del comprobante (B001, F001) y SUNAT exige que
                cada tipo tenga el suyo.
              </Empty>
            )}
          </Panel>

          <Panel title="Nueva serie" icon="file">
            <form action={crearSerie.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
              <Field
                label="Tipo de comprobante"
                name="document_type"
                options={TIPOS_COMPROBANTE.map((t) => ({ value: t.valor, label: t.label }))}
              />
              <Field
                label="Serie"
                name="serie"
                required
                placeholder="B001"
                hint="Boleta empieza con B, factura con F, nota de venta con NV, ticket con T. Siempre tres dígitos."
              />
              <Field
                label="Último número emitido"
                name="correlativo"
                type="number"
                defaultValue={0}
                hint="Dejá 0 si arrancás de cero. Si venías de otro sistema, poné el último que emitiste y el próximo sale correcto."
              />
              {locations && locations.length > 0 && (
                <Field
                  label="Sede"
                  name="location_id"
                  options={[
                    { value: "", label: "Todas" },
                    ...locations.map((l) => ({ value: l.id, label: l.name })),
                  ]}
                  hint="Si dos cajas emiten a la vez conviene una serie por sede."
                />
              )}
              <button type="submit" className="btn-hud btn-hud-primary mt-1">
                Crear serie
              </button>
            </form>
          </Panel>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Nueva venta" icon="tag">
            <NuevaVenta
              orgId={params.id}
              productos={(productos ?? []) as { id: string; name: string; price: number | null }[]}
              locations={locations ?? []}
              series={listaSeries}
            />
          </Panel>

          <Panel
            title={
              pendientes > 0
                ? `Últimos comprobantes · ${pendientes} sin enviar`
                : "Últimos comprobantes"
            }
            icon="file"
          >
            {emitidos.length > 0 ? (
              <div className="rows">
                {emitidos.map((c) => {
                  const estado = ESTADO[c.emision_estado] ?? { label: c.emision_estado };
                  return (
                    <Link
                      key={c.id}
                      href={`/dashboard/org/${params.id}/ventas/${c.id}`}
                      className="row no-underline"
                    >
                      <div className="row-main">
                        <div className="row-t">
                          {numeroFormateado(c.document_series, c.document_number)}
                        </div>
                        <div className="row-s">
                          {c.transaction_date}
                          {" · "}
                          {c.customer_name ?? "Consumidor final"}
                          {c.customer_doc_number ? ` (${c.customer_doc_number})` : ""}
                          {" · "}
                          <span style={estado.color ? { color: estado.color } : undefined}>
                            {estado.label}
                          </span>
                        </div>
                      </div>
                      <div className="row-v pos">
                        {money(Number(c.total ?? 0), c.currency ?? undefined)}
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <Empty>
                Todavía no se emitió ningún comprobante. Los movimientos cargados
                desde Transacciones no aparecen acá: sólo las ventas con número.
              </Empty>
            )}
          </Panel>
        </div>
      )}
    </OrgShell>
  );
}
