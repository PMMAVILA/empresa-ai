import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import Kpi from "@/components/Kpi";
import { SerieTiempo } from "@/components/Grafico";
import TablaReporte from "@/components/TablaReporte";
import { money } from "@/lib/money";
import { rangoDesdeParams, type PeriodType } from "@/lib/reports/periods";
import FiltroPeriodo from "@/components/FiltroPeriodo";
import {
  ROLES,
  resumirCampos,
  columnasDeBitacora,
  type Campo,
} from "@/lib/bitacoras/modelo";
import {
  addCampo,
  toggleCampo,
  addSujeto,
  cerrarSujeto,
  addRegistro,
  deleteBitacora,
} from "../actions";

type Params = {
  error?: string;
  periodo?: string;
  desde?: string;
  hasta?: string;
  sujeto?: string;
  /** Qué campo se grafica. Por defecto, la primera merma o conteo. */
  campo?: string;
};

export default async function BitacoraPage(props: {
  params: Promise<{ id: string; bitacoraId: string }>;
  searchParams: Promise<Params>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "bitacoras");

  const rango = rangoDesdeParams(searchParams.periodo, searchParams.desde, searchParams.hasta);
  const sujetoFiltrado = searchParams.sujeto || null;

  const [{ data: bitacora }, { data: camposRaw }, { data: locations }] = await Promise.all([
    supabase
      .from("bitacoras")
      .select("id, name, description, frecuencia, usa_sujetos, sujeto_label, activa")
      .eq("id", params.bitacoraId)
      .eq("organization_id", params.id)
      .maybeSingle(),
    supabase
      .from("bitacora_campos")
      .select("id, clave, label, tipo, rol, unidad, requerido, opciones, orden, activo")
      .eq("bitacora_id", params.bitacoraId)
      .order("orden"),
    supabase.from("locations").select("id, name").eq("organization_id", params.id).order("name"),
  ]);

  if (!bitacora) notFound();

  const campos = (camposRaw ?? []) as (Campo & { id: string })[];
  const activos = campos.filter((c) => c.activo !== false);

  // El campo que se grafica: el pedido, o la primera merma, o el
  // primer conteo. Una medida sola no sirve de default porque su
  // acumulado no significa nada.
  const graficables = activos.filter((c) => c.rol === "merma" || c.rol === "conteo");
  const campoSerie =
    graficables.find((c) => c.clave === searchParams.campo) ?? graficables[0] ?? null;

  const [{ data: estados }, { data: registrosRaw }, { data: serie }] = await Promise.all([
    supabase.rpc("bitacora_estado_sujetos", {
      p_bitacora_id: params.bitacoraId,
      p_desde: null,
      p_hasta: null,
    }),
    supabase.rpc("bitacora_registros_tabla", {
      p_bitacora_id: params.bitacoraId,
      p_desde: rango.start,
      p_hasta: rango.end,
      p_sujeto_id: sujetoFiltrado,
    }),
    campoSerie
      ? supabase.rpc("bitacora_serie", {
          p_bitacora_id: params.bitacoraId,
          p_campo: campoSerie.clave,
          p_desde: rango.start,
          p_hasta: rango.end,
          p_sujeto_id: sujetoFiltrado,
        })
      : Promise.resolve({ data: [] }),
  ]);

  const sujetos = (estados ?? []) as Array<{
    sujeto_id: string;
    sujeto: string;
    poblacion_inicial: string | null;
    unidad_poblacion: string | null;
    merma_acumulada: string;
    poblacion_actual: string | null;
    tasa_merma: string | null;
    registros: number;
    ultimo_registro: string | null;
    dias_sin_cargar: number | null;
  }>;

  const registros = (registrosRaw ?? []) as Array<{
    id: string;
    fecha: string;
    sujeto: string;
    datos: Record<string, unknown>;
    nota: string | null;
    cargado_por: string;
  }>;

  // La tabla se arma aplanando el jsonb: las columnas salen de las
  // definiciones de campos, así que una bitácora nueva ya tiene su
  // reporte sin que nadie escriba nada.
  const columnas = columnasDeBitacora(activos, bitacora.usa_sujetos);
  const filas = registros.map((r) => ({
    fecha: r.fecha,
    sujeto: r.sujeto,
    ...r.datos,
    nota: r.nota,
    cargado_por: r.cargado_por,
  }));

  const resumen = resumirCampos(
    activos,
    registros.map((r) => r.datos)
  );

  const puntos = ((serie ?? []) as { fecha: string; valor: string; acumulado: string }[]).map(
    (p) => ({
      etiqueta: p.fecha.slice(5),
      valor: Number(p.valor),
      valor2: Number(p.acumulado),
    })
  );

  const exportar = `/dashboard/org/${params.id}/reports/export?${new URLSearchParams({
    r: `bitacora:${params.bitacoraId}`,
    periodo: searchParams.periodo ?? "monthly",
    ...(searchParams.desde ? { desde: searchParams.desde } : {}),
    ...(searchParams.hasta ? { hasta: searchParams.hasta } : {}),
    ...(sujetoFiltrado ? { sujeto: sujetoFiltrado } : {}),
  }).toString()}`;

  const etiquetaSujeto = bitacora.sujeto_label;

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="bitacoras"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead title={bitacora.name.toUpperCase()} description={bitacora.description ?? undefined} />
      <ErrorBanner message={searchParams.error} />

      <Link
        href={`/dashboard/org/${params.id}/bitacoras`}
        className="btn-hud relative z-10 mb-4 inline-flex no-underline"
      >
        Volver a bitácoras
      </Link>

      <FiltroPeriodo
        action={`/dashboard/org/${params.id}/bitacoras/${params.bitacoraId}`}
        periodo={(searchParams.periodo as PeriodType) ?? "monthly"}
        desde={searchParams.desde}
        hasta={searchParams.hasta}
      >
        {bitacora.usa_sujetos && sujetos.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label className="label" htmlFor="f-sujeto">
              {etiquetaSujeto}
            </label>
            <select id="f-sujeto" name="sujeto" defaultValue={sujetoFiltrado ?? ""}>
              <option value="">Todos</option>
              {sujetos.map((s) => (
                <option key={s.sujeto_id} value={s.sujeto_id}>
                  {s.sujeto}
                </option>
              ))}
            </select>
          </div>
        )}
        {campoSerie && <input type="hidden" name="campo" value={campoSerie.clave} />}
      </FiltroPeriodo>

      {resumen.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          {resumen.slice(0, 4).map((r) => (
            <Kpi
              key={r.clave}
              label={r.label}
              valor={
                r.rol === "costo"
                  ? money(r.valor)
                  : `${r.valor.toLocaleString("es-PE")}${r.unidad ? ` ${r.unidad}` : ""}`
              }
              hint={
                r.operacion === "promedio"
                  ? `Promedio de ${r.aportes} registros · entre ${r.minimo} y ${r.maximo}`
                  : `Total del período · ${r.aportes} registros`
              }
              tono={r.rol === "merma" ? "loss" : undefined}
            />
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {bitacora.usa_sujetos && (
          <Panel title={`${etiquetaSujeto}es`} icon="grip">
            {sujetos.length > 0 ? (
              <div className="rows">
                {sujetos.map((s) => {
                  const tasa = s.tasa_merma === null ? null : Number(s.tasa_merma);
                  const frio = s.dias_sin_cargar !== null && s.dias_sin_cargar > 2;
                  return (
                    <div key={s.sujeto_id} className="row">
                      <div className="row-main">
                        <div className="row-t">{s.sujeto}</div>
                        <div className="row-s">
                          {s.poblacion_inicial !== null ? (
                            <>
                              {Number(s.poblacion_actual).toLocaleString("es-PE")} de{" "}
                              {Number(s.poblacion_inicial).toLocaleString("es-PE")}
                              {s.unidad_poblacion ? ` ${s.unidad_poblacion}` : ""}
                              {" · merma "}
                              {Number(s.merma_acumulada).toLocaleString("es-PE")}
                            </>
                          ) : (
                            <>Sin población inicial cargada — no se puede calcular la tasa</>
                          )}
                          {s.ultimo_registro && (
                            <span style={frio ? { color: "var(--spark)" } : undefined}>
                              {" · último "}
                              {s.ultimo_registro}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {tasa !== null && (
                          <div
                            className="row-v"
                            style={{ color: tasa > 5 ? "var(--spark)" : "var(--amber)" }}
                          >
                            {tasa}%
                          </div>
                        )}
                        <form action={cerrarSujeto.bind(null, params.id, bitacora.id, s.sujeto_id)}>
                          <button type="submit" className="btn-hud">
                            Cerrar
                          </button>
                        </form>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty>
                Todavía no hay ning{etiquetaSujeto.endsWith("a") ? "una" : "ún"}{" "}
                {etiquetaSujeto.toLowerCase()}. Cargá el primero para poder anotar
                sobre él.
              </Empty>
            )}

            <form
              action={addSujeto.bind(null, params.id, bitacora.id)}
              className="relative z-10 mt-3 flex flex-col gap-3 border-t pt-3"
              style={{ borderColor: "var(--line)" }}
            >
              <p className="label">Nuevo {etiquetaSujeto.toLowerCase()}</p>
              <Field label="Nombre" name="nombre" required placeholder={`${etiquetaSujeto} 3`} />
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Población inicial"
                  name="poblacion_inicial"
                  type="number"
                  step="0.01"
                  placeholder="5000"
                  hint="Con cuántos arranca. Sin esto no hay tasa."
                />
                <Field label="Unidad" name="unidad_poblacion" placeholder="pollos" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Inicio" name="inicio" type="date" />
                {locations && locations.length > 0 && (
                  <Field
                    label="Sede"
                    name="location_id"
                    options={[
                      { value: "", label: "Sin sede" },
                      ...locations.map((l) => ({ value: l.id, label: l.name })),
                    ]}
                  />
                )}
              </div>
              <button type="submit" className="btn-hud self-start">
                Agregar {etiquetaSujeto.toLowerCase()}
              </button>
            </form>
          </Panel>
        )}

        <Panel title="Anotar" icon="clipboard">
          {activos.length === 0 ? (
            <Empty>
              Esta bitácora todavía no tiene campos. Definí abajo qué se anota
              —por ejemplo &quot;Muertes&quot; como merma— y recién ahí vas a poder cargar.
            </Empty>
          ) : (
            <form
              action={addRegistro.bind(null, params.id, bitacora.id)}
              className="relative z-10 flex flex-col gap-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Fecha"
                  name="fecha"
                  type="date"
                  defaultValue={new Date().toISOString().slice(0, 10)}
                  required
                />
                {bitacora.usa_sujetos && (
                  <Field
                    label={etiquetaSujeto}
                    name="sujeto_id"
                    options={[
                      { value: "", label: `Sin ${etiquetaSujeto.toLowerCase()}` },
                      ...sujetos.map((s) => ({ value: s.sujeto_id, label: s.sujeto })),
                    ]}
                  />
                )}
              </div>

              {activos.map((c) => {
                const etiqueta = c.unidad ? `${c.label} (${c.unidad})` : c.label;
                const ayuda = ROLES.find((r) => r.valor === c.rol);

                if (c.tipo === "opcion") {
                  return (
                    <Field
                      key={c.clave}
                      label={etiqueta}
                      name={`c_${c.clave}`}
                      required={c.requerido}
                      options={[
                        { value: "", label: "—" },
                        ...(c.opciones ?? []).map((o) => ({ value: o, label: o })),
                      ]}
                    />
                  );
                }

                if (c.tipo === "booleano") {
                  return (
                    <label key={c.clave} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name={`c_${c.clave}`} value="1" />
                      {etiqueta}
                    </label>
                  );
                }

                return (
                  <Field
                    key={c.clave}
                    label={etiqueta}
                    name={`c_${c.clave}`}
                    type={
                      c.tipo === "numero" || c.tipo === "entero"
                        ? "number"
                        : c.tipo === "fecha"
                          ? "date"
                          : "text"
                    }
                    step={c.tipo === "numero" ? "0.01" : undefined}
                    required={c.requerido}
                    hint={c.rol === "merma" ? ayuda?.ayuda : undefined}
                  />
                );
              })}

              <Field label="Nota" name="nota" placeholder="Algo que valga la pena recordar" />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">
                Anotar
              </button>
            </form>
          )}
        </Panel>

        {campoSerie && puntos.length > 1 && (
          <Panel title={`${campoSerie.label} por día`} icon="trend">
            <SerieTiempo
              datos={puntos}
              etiqueta={campoSerie.label}
              etiqueta2="Acumulado"
            />
            {graficables.length > 1 && (
              <div className="tabs relative z-10 mt-2">
                {graficables.map((c) => (
                  <Link
                    key={c.clave}
                    href={`/dashboard/org/${params.id}/bitacoras/${params.bitacoraId}?${new URLSearchParams(
                      {
                        ...(searchParams.periodo ? { periodo: searchParams.periodo } : {}),
                        ...(sujetoFiltrado ? { sujeto: sujetoFiltrado } : {}),
                        campo: c.clave,
                      }
                    ).toString()}`}
                    className="tab no-underline"
                    aria-current={c.clave === campoSerie.clave ? "page" : undefined}
                  >
                    {c.label}
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        )}

        <Panel title="Qué se anota" icon="cog">
          {campos.length > 0 && (
            <div className="rows relative z-10">
              {campos.map((c) => (
                <div key={c.id} className="row">
                  <div className="row-main">
                    <div className="row-t">
                      {c.label}
                      {c.activo === false && <span className="text-xs opacity-60"> · retirado</span>}
                    </div>
                    <div className="row-s">
                      {ROLES.find((r) => r.valor === c.rol)?.label ?? c.rol}
                      {c.unidad ? ` · ${c.unidad}` : ""}
                      {c.requerido ? " · obligatorio" : ""}
                    </div>
                  </div>
                  <form action={toggleCampo.bind(null, params.id, bitacora.id, c.id, c.activo !== false)}>
                    <button type="submit" className="btn-hud">
                      {c.activo === false ? "Reactivar" : "Retirar"}
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}

          <form
            action={addCampo.bind(null, params.id, bitacora.id)}
            className="relative z-10 mt-3 flex flex-col gap-3 border-t pt-3"
            style={{ borderColor: "var(--line)" }}
          >
            <p className="label">Nuevo campo</p>
            <Field label="Nombre" name="label" required placeholder="Muertes" />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Tipo de dato"
                name="tipo"
                defaultValue="entero"
                options={[
                  { value: "entero", label: "Número entero" },
                  { value: "numero", label: "Número con decimales" },
                  { value: "texto", label: "Texto" },
                  { value: "opcion", label: "Lista de opciones" },
                  { value: "booleano", label: "Sí / No" },
                  { value: "fecha", label: "Fecha" },
                ]}
              />
              <Field label="Unidad" name="unidad" placeholder="kg, °C, unidades" />
            </div>
            <Field
              label="Qué hacemos con este número"
              name="rol"
              defaultValue="conteo"
              options={ROLES.map((r) => ({ value: r.valor, label: r.label }))}
              hint="Merma se resta de la población y produce la tasa. Conteo se suma. Medida se promedia — sumar temperaturas no significa nada."
            />
            <Field
              label="Opciones"
              name="opciones"
              placeholder="Sol, Lluvia, Nublado"
              hint="Sólo si elegiste «Lista de opciones». Separadas por coma."
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="requerido" value="1" />
              Obligatorio
            </label>
            <button type="submit" className="btn-hud self-start">
              Agregar campo
            </button>
          </form>
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title={`Registros · ${rango.start} a ${rango.end}`} icon="file">
          <a href={exportar} className="btn-hud btn-hud-primary relative z-10 mb-3 inline-flex no-underline">
            Descargar Excel
          </a>
          <TablaReporte columnas={columnas} filas={filas} />
        </Panel>
      </div>

      <div className="mt-4">
        <DeleteButton
          action={deleteBitacora.bind(null, params.id, bitacora.id)}
          confirmText={`¿Borrar la bitácora "${bitacora.name}"? Se van también todos sus registros y no se puede deshacer.`}
        />
      </div>
    </OrgShell>
  );
}
