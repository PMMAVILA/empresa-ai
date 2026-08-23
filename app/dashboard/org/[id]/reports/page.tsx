import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import FiltroPeriodo from "@/components/FiltroPeriodo";
import Kpi from "@/components/Kpi";
import { SerieTiempo, Barras } from "@/components/Grafico";
import TablaReporte from "@/components/TablaReporte";
import { money } from "@/lib/money";
import { rangoDesdeParams, type PeriodType } from "@/lib/reports/periods";
import { contarLaHistoria, proyeccion, type ResumenPeriodo } from "@/lib/reports/consejos";
import { REPORTES, buscarReporte, argumentosDe } from "@/lib/reports/catalogo";
import { generateReport, deleteReport } from "./actions";

const PERIOD_LABELS: Record<string, string> = {
  daily: "Diario",
  weekly: "Semanal",
  monthly: "Mensual",
  quarterly: "Trimestral",
  annual: "Anual",
  custom: "Personalizado",
};

const VACIO: ResumenPeriodo = {
  ingresos: 0,
  egresos: 0,
  utilidad: 0,
  ventas: 0,
  ticket_promedio: 0,
  descuentos: 0,
};

const numerar = (r: Record<string, unknown> | undefined | null): ResumenPeriodo =>
  r
    ? {
        ingresos: Number(r.ingresos ?? 0),
        egresos: Number(r.egresos ?? 0),
        utilidad: Number(r.utilidad ?? 0),
        ventas: Number(r.ventas ?? 0),
        ticket_promedio: Number(r.ticket_promedio ?? 0),
        descuentos: Number(r.descuentos ?? 0),
      }
    : VACIO;

const primera = <T,>(d: T[] | T | null): T | null => (Array.isArray(d) ? (d[0] ?? null) : d);

type Params = {
  error?: string;
  periodo?: string;
  desde?: string;
  hasta?: string;
  sede?: string;
  /** Qué reporte se está mirando. Ausente = el resumen con gráficas. */
  r?: string;
};

export default async function ReportsPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "reports");

  const rango = rangoDesdeParams(
    searchParams.periodo,
    searchParams.desde,
    searchParams.hasta,
    "quarterly"
  );
  const sede = searchParams.sede || null;
  const elegido = buscarReporte(searchParams.r);
  const esResumen = !elegido && searchParams.r !== "guardados";

  const [{ data: locations }, { data: bitacoras }] = await Promise.all([
    supabase
      .from("locations")
      .select("id, name")
      .eq("organization_id", params.id)
      .order("name"),
    // Las bitácoras aportan sus propios reportes. Se listan acá pero
    // se miran en su propia pantalla, que además tiene el formulario
    // de carga y la curva: mostrar sólo la tabla sería la mitad.
    supabase
      .from("bitacoras")
      .select("id, name, description")
      .eq("organization_id", params.id)
      .eq("activa", true)
      .order("name"),
  ]);

  /** La misma query string, cambiando qué reporte se mira. */
  const conReporte = (slug: string) => {
    const q = new URLSearchParams();
    if (searchParams.periodo) q.set("periodo", searchParams.periodo);
    if (searchParams.desde) q.set("desde", searchParams.desde);
    if (searchParams.hasta) q.set("hasta", searchParams.hasta);
    if (searchParams.sede) q.set("sede", searchParams.sede);
    if (slug) q.set("r", slug);
    const s = q.toString();
    return `/dashboard/org/${params.id}/reports${s ? `?${s}` : ""}`;
  };

  const ITEMS = [
    { slug: "", label: "Resumen y gráficas", descripcion: "Cómo viene el período, con el análisis escrito." },
    ...REPORTES.map((r) => ({ slug: r.slug, label: r.label, descripcion: r.descripcion })),
    { slug: "guardados", label: "Reportes guardados", descripcion: "Los que se escribieron y archivaron con fecha." },
  ];

  const deBitacoras = ((bitacoras ?? []) as { id: string; name: string; description: string | null }[]).map(
    (b) => ({
      href: `/dashboard/org/${params.id}/bitacoras/${b.id}`,
      label: b.name,
      descripcion: b.description ?? "Bitácora del negocio: registros, curva y Excel.",
    })
  );

  const activo = esResumen ? "" : (elegido?.slug ?? "guardados");

  const lista = (
    <Panel title="Reportes" icon="trend">
      <div className="rows relative z-10">
        {ITEMS.map((it) => (
          <Link
            key={it.slug || "resumen"}
            href={conReporte(it.slug)}
            className="row no-underline"
            aria-current={activo === it.slug ? "page" : undefined}
            style={
              activo === it.slug
                ? { borderColor: "var(--line-lit)", background: "var(--glass)" }
                : undefined
            }
          >
            <div className="row-main">
              <div className="row-t">{it.label}</div>
              <div className="row-s">{it.descripcion}</div>
            </div>
          </Link>
        ))}

        {deBitacoras.length > 0 && (
          <>
            <p className="label mt-2">Bitácoras</p>
            {deBitacoras.map((b) => (
              <Link key={b.href} href={b.href} className="row no-underline">
                <div className="row-main">
                  <div className="row-t">{b.label}</div>
                  <div className="row-s">{b.descripcion}</div>
                </div>
              </Link>
            ))}
          </>
        )}
      </div>
    </Panel>
  );

  const filtro = (
    <FiltroPeriodo
      action={`/dashboard/org/${params.id}/reports`}
      periodo={(searchParams.periodo as PeriodType) ?? "quarterly"}
      desde={searchParams.desde}
      hasta={searchParams.hasta}
      sede={searchParams.sede}
      locations={locations ?? []}
    >
      {activo && <input type="hidden" name="r" value={activo} />}
    </FiltroPeriodo>
  );

  // ── Un reporte en tabla ───────────────────────────────────────
  if (elegido) {
    const { data, error } = await supabase.rpc(
      elegido.rpc,
      argumentosDe(elegido, { orgId: params.id, desde: rango.start, hasta: rango.end, sede })
    );

    const exportar = `/dashboard/org/${params.id}/reports/export?${new URLSearchParams({
      r: elegido.slug,
      ...(searchParams.periodo ? { periodo: searchParams.periodo } : {}),
      ...(searchParams.desde ? { desde: searchParams.desde } : {}),
      ...(searchParams.hasta ? { hasta: searchParams.hasta } : {}),
      ...(searchParams.sede ? { sede: searchParams.sede } : {}),
    }).toString()}`;

    return (
      <OrgShell
        orgId={params.id}
        orgName={org.name}
        section="reports"
        email={user.email}
        deniedViews={deniedViews}
      >
        <PageHead
          title={elegido.label.toUpperCase()}
          description={
            elegido.usaPeriodo
              ? `${elegido.descripcion} · Del ${rango.start} al ${rango.end}.`
              : elegido.descripcion
          }
        />
        <ErrorBanner message={searchParams.error ?? error?.message} />
        {filtro}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
          {lista}

          <Panel title={elegido.label} icon="file">
            <a href={exportar} className="btn-hud btn-hud-primary relative z-10 mb-3 inline-flex no-underline">
              Descargar Excel
            </a>
            <TablaReporte
              columnas={elegido.columnas}
              filas={(data ?? []) as Record<string, unknown>[]}
            />
          </Panel>
        </div>
      </OrgShell>
    );
  }

  // ── Reportes guardados (narrativa escrita por el modelo) ──────
  if (!esResumen) {
    const { data: reports } = await supabase
      .from("reports")
      .select("id, period_type, period_start, period_end, narrative, created_at")
      .eq("organization_id", params.id)
      .order("created_at", { ascending: false })
      .limit(30);

    return (
      <OrgShell
        orgId={params.id}
        orgName={org.name}
        section="reports"
        email={user.email}
        deniedViews={deniedViews}
      >
        <PageHead
          title="REPORTES GUARDADOS"
          description="El resumen de las otras pestañas se recalcula cada vez que se abre. Esto es para dejar uno escrito y fechado."
        />
        <ErrorBanner message={searchParams.error} />

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
          {lista}

          <div className="grid items-start gap-4">
            <Panel title="Guardar un reporte" icon="file">
              <form
                action={generateReport.bind(null, params.id)}
                className="relative z-10 flex flex-col gap-3"
              >
                <Field
                  label="Período"
                  name="period_type"
                  defaultValue="monthly"
                  options={Object.entries(PERIOD_LABELS).map(([value, label]) => ({ value, label }))}
                />
                <div className="flex gap-2">
                  <Field label="Desde" name="custom_start" type="date" />
                  <Field label="Hasta" name="custom_end" type="date" />
                </div>
                <p className="row-s">
                  &quot;Desde&quot;/&quot;Hasta&quot; solo aplican si elegís Personalizado.
                </p>
                <button type="submit" className="btn-hud btn-hud-primary mt-1">
                  Generar y guardar
                </button>
              </form>
            </Panel>

            <Panel title={`${reports?.length ?? 0} guardados`} icon="file">
              {reports && reports.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {reports.map((r) => (
                    <div key={r.id} className="row flex-col items-stretch !gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="row-main">
                          <div className="row-t">{PERIOD_LABELS[r.period_type] ?? r.period_type}</div>
                          <div className="row-s">
                            {r.period_start} a {r.period_end}
                          </div>
                        </div>
                        <DeleteButton
                          action={deleteReport.bind(null, params.id, r.id)}
                          confirmText="¿Eliminar este reporte? Esta acción no se puede deshacer."
                          compact
                        />
                      </div>
                      <p
                        className="relative z-10 whitespace-pre-wrap text-xs leading-relaxed"
                        style={{ color: "var(--ink-3)" }}
                      >
                        {r.narrative}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty>Todavía no guardaste ninguno.</Empty>
              )}
            </Panel>
          </div>
        </div>
      </OrgShell>
    );
  }

  // ── Resumen con gráficas (la vista por defecto) ───────────────
  const argsPeriodo = {
    org_id: params.id,
    p_desde: rango.start,
    p_hasta: rango.end,
    p_location_id: sede,
  };

  const [
    { data: resumenActual },
    { data: resumenAnterior },
    { data: porDia },
    { data: porSede },
    { data: porCampana },
    { data: porProducto },
  ] = await Promise.all([
    supabase.rpc("reporte_resumen", argsPeriodo),
    supabase.rpc("reporte_resumen", {
      org_id: params.id,
      p_desde: rango.previousStart,
      p_hasta: rango.previousEnd,
      p_location_id: sede,
    }),
    supabase.rpc("reporte_por_dia", argsPeriodo),
    supabase.rpc("reporte_por_sede", {
      org_id: params.id,
      p_desde: rango.start,
      p_hasta: rango.end,
    }),
    supabase.rpc("reporte_por_campana", argsPeriodo),
    supabase.rpc("reporte_por_producto", { ...argsPeriodo, p_limite: 10 }),
  ]);

  const actual = numerar(primera(resumenActual) as Record<string, unknown> | null);
  const anterior = numerar(primera(resumenAnterior) as Record<string, unknown> | null);

  const dias = ((porDia ?? []) as { dia: string; ingresos: string; egresos: string; ventas: number }[]).map(
    (d) => ({
      dia: d.dia,
      ingresos: Number(d.ingresos),
      egresos: Number(d.egresos),
      ventas: Number(d.ventas),
    })
  );
  const sedes = (
    (porSede ?? []) as { sede: string; ingresos: string; utilidad: string; ventas: number }[]
  ).map((s) => ({
    sede: s.sede,
    ingresos: Number(s.ingresos),
    utilidad: Number(s.utilidad),
    ventas: Number(s.ventas),
  }));
  const campanas = (
    (porCampana ?? []) as {
      campana: string;
      usos: number;
      descuento: string;
      ingreso_atribuido: string;
    }[]
  ).map((c) => ({
    campana: c.campana,
    usos: Number(c.usos),
    descuento: Number(c.descuento),
    ingreso_atribuido: Number(c.ingreso_atribuido),
  }));
  const productos = (
    (porProducto ?? []) as { producto: string; unidades: string; ingresos: string }[]
  ).map((p) => ({
    producto: p.producto,
    unidades: Number(p.unidades),
    ingresos: Number(p.ingresos),
  }));

  const serie = dias.map((d) => ({ dia: d.dia, ingresos: d.ingresos, ventas: d.ventas }));
  const historia = contarLaHistoria({
    actual,
    anterior,
    porDia: serie,
    porSede: sedes,
    porCampana: campanas,
    porProducto: productos,
  });
  const proy = proyeccion(serie);

  const variacion =
    anterior.ingresos > 0 ? (actual.ingresos - anterior.ingresos) / anterior.ingresos : null;

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="reports"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="REPORTES"
        description={`${rango.label} · del ${rango.start} al ${rango.end}${
          sede ? "" : " · todas las sedes"
        }. Comparado contra el período anterior de igual duración (${rango.previousStart} a ${rango.previousEnd}).`}
      />
      <ErrorBanner message={searchParams.error} />
      {filtro}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        {lista}

        <div className="grid items-start gap-4">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Kpi
              label="Ingresos"
              valor={money(actual.ingresos)}
              hint={
                variacion === null
                  ? "Sin período anterior para comparar"
                  : `${variacion >= 0 ? "+" : ""}${(variacion * 100).toFixed(1)}% vs. período anterior`
              }
              tono="profit"
            />
            <Kpi label="Egresos" valor={money(actual.egresos)} tono="loss" />
            <Kpi
              label="Utilidad"
              valor={money(actual.utilidad)}
              hint={
                actual.ingresos > 0
                  ? `Margen ${((actual.utilidad / actual.ingresos) * 100).toFixed(1)}%`
                  : undefined
              }
              tono={actual.utilidad >= 0 ? "profit" : "loss"}
            />
            <Kpi
              label="Ticket promedio"
              valor={money(actual.ticket_promedio)}
              hint={`${actual.ventas} ventas · ${money(actual.descuentos)} en descuentos`}
            />
          </div>

          {/* El spot de storytelling: lo primero que se lee, antes que
              cualquier tabla. Las tablas contestan "cuánto"; esto
              contesta "y entonces qué hago". */}
          <Panel title={historia.titular} icon="bolt">
            <div className="relative z-10 flex flex-col gap-3">
              {historia.parrafos.map((p, i) => (
                <p key={i} className="text-sm leading-relaxed" style={{ color: "var(--ink-2)" }}>
                  {p}
                </p>
              ))}

              {historia.consejos.length > 0 && (
                <div className="mt-1 flex flex-col gap-2">
                  <div className="label">Qué haría con esto</div>
                  {historia.consejos.map((c, i) => (
                    <p key={i} className="text-sm leading-relaxed">
                      · {c}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </Panel>

          <div className="grid items-start gap-4 xl:grid-cols-2">
            <Panel title="Ingresos y egresos por día" icon="trend">
              <SerieTiempo
                datos={dias.map((d) => ({
                  etiqueta: d.dia.slice(5),
                  valor: d.ingresos,
                  valor2: d.egresos,
                }))}
                etiqueta="Ingresos"
                etiqueta2="Egresos"
              />
            </Panel>

            <Panel title="Proyección a 30 días" icon="trend">
              {proy ? (
                <div className="relative z-10 flex flex-col gap-2">
                  <Kpi
                    label="Ingresos proyectados"
                    valor={money(proy.total)}
                    hint={`${money(proy.porDia)} por día · confianza ${proy.confianza}`}
                  />
                  <p className="row-s">
                    Es una recta ajustada sobre los {dias.length} días del período, no un
                    pronóstico: no sabe de feriados, campañas nuevas ni quiebres de stock.
                    Sirve para ordenar compras.
                  </p>
                </div>
              ) : (
                <Empty>
                  La proyección aparece con al menos 90 días de ventas cargadas (ahora hay{" "}
                  {dias.length} en el período elegido). Con menos, la recta sigue el ruido y
                  da un número que parece un pronóstico sin serlo.
                </Empty>
              )}
            </Panel>

            <Panel title="Por campaña" icon="tag">
              {campanas.length > 0 ? (
                <Barras
                  datos={campanas.map((c) => ({
                    etiqueta: c.campana,
                    valor: c.ingreso_atribuido,
                    nota: `${c.usos} ventas · ${money(c.descuento)} resignados · ${
                      c.descuento > 0 ? (c.ingreso_atribuido / c.descuento).toFixed(1) : "—"
                    } vendidos por sol`,
                  }))}
                  formato={(n) => money(n)}
                />
              ) : (
                <Empty>
                  Ninguna venta del período llevó descuento de campaña. Cuando las haya, acá
                  se ve cuánto se resignó y cuánto se movió con eso.
                </Empty>
              )}
            </Panel>

            <Panel title="Productos que más facturan" icon="box">
              {productos.length > 0 ? (
                <Barras
                  datos={productos.map((p) => ({
                    etiqueta: p.producto,
                    valor: p.ingresos,
                    nota: `${p.unidades} unidades`,
                  }))}
                  formato={(n) => money(n)}
                />
              ) : (
                <Empty>Sin ventas con detalle de producto en el período.</Empty>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </OrgShell>
  );
}
