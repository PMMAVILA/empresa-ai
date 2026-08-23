import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createBitacora } from "./actions";

const FRECUENCIA: Record<string, string> = {
  diaria: "Todos los días",
  semanal: "Cada semana",
  mensual: "Cada mes",
  eventual: "Cuando pasa algo",
};

export default async function BitacorasPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "bitacoras");

  const { data: bitacoras } = await supabase
    .from("bitacoras")
    .select("id, name, description, frecuencia, usa_sujetos, sujeto_label, activa")
    .eq("organization_id", params.id)
    .order("activa", { ascending: false })
    .order("created_at", { ascending: false });

  const ids = (bitacoras ?? []).map((b) => b.id);

  // Cuántos registros tiene cada una y cuándo se cargó el último: una
  // bitácora que nadie completa hace tres semanas es lo primero que
  // hay que ver desde acá.
  const { data: ultimos } = ids.length
    ? await supabase
        .from("bitacora_registros")
        .select("bitacora_id, fecha")
        .in("bitacora_id", ids)
        .order("fecha", { ascending: false })
    : { data: [] };

  const resumen = new Map<string, { total: number; ultima: string }>();
  for (const r of (ultimos ?? []) as { bitacora_id: string; fecha: string }[]) {
    const acc = resumen.get(r.bitacora_id);
    if (acc) acc.total += 1;
    else resumen.set(r.bitacora_id, { total: 1, ultima: r.fecha });
  }

  const hoy = new Date().toISOString().slice(0, 10);
  const diasDesde = (fecha: string) =>
    Math.round((new Date(hoy).getTime() - new Date(fecha).getTime()) / 86_400_000);

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="bitacoras"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="BITÁCORAS"
        description="Lo que tu negocio necesita anotar y nosotros no podíamos adivinar: mortalidad de un lote, temperatura de una cámara, kilos producidos. Vos definís qué campos tiene; los gráficos, las tablas y el Excel salen solos."
      />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${bitacoras?.length ?? 0} bitácoras`} icon="clipboard">
          {bitacoras && bitacoras.length > 0 ? (
            <div className="rows">
              {bitacoras.map((b) => {
                const r = resumen.get(b.id);
                const atrasada =
                  r && b.frecuencia === "diaria" && diasDesde(r.ultima) > 2;
                return (
                  <Link
                    key={b.id}
                    href={`/dashboard/org/${params.id}/bitacoras/${b.id}`}
                    className="row no-underline"
                  >
                    <div className="row-main">
                      <div className="row-t">
                        {b.name}
                        {!b.activa && <span className="text-xs opacity-60"> · pausada</span>}
                      </div>
                      <div className="row-s">
                        {FRECUENCIA[b.frecuencia] ?? b.frecuencia}
                        {r ? (
                          <>
                            {" · "}
                            {r.total} registro{r.total === 1 ? "" : "s"}
                            <span style={atrasada ? { color: "var(--spark)" } : undefined}>
                              {" · último el "}
                              {r.ultima}
                            </span>
                          </>
                        ) : (
                          " · sin registros todavía"
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <Empty>
              Todavía no hay ninguna. Creá la primera con el formulario de al lado
              — o pedísela al asistente en la Consola: &quot;quiero seguir la
              mortalidad diaria de mis pollos por galpón&quot;.
            </Empty>
          )}
        </Panel>

        <Panel title="Nueva bitácora" icon="clipboard">
          <form
            action={createBitacora.bind(null, params.id)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field
              label="Nombre"
              name="name"
              required
              placeholder="Mortalidad de pollos"
              hint="Cómo la vas a buscar después."
            />
            <Field
              label="Descripción"
              name="description"
              placeholder="Muertes diarias por galpón, para seguir la tasa del lote"
            />
            <Field
              label="Con qué frecuencia se anota"
              name="frecuencia"
              defaultValue="diaria"
              options={Object.entries(FRECUENCIA).map(([value, label]) => ({ value, label }))}
              hint="Sirve para avisarte si dejaste de cargar, no para impedirte cargar dos veces."
            />

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="usa_sujetos" value="1" defaultChecked />
              Se anota sobre algo en particular
            </label>
            <Field
              label="¿Cómo le llamás a eso?"
              name="sujeto_label"
              defaultValue="Galpón"
              placeholder="Galpón, Lote, Máquina, Cámara"
              hint="Se usa en pantalla: vas a ver «Nuevo galpón» en vez de «Nuevo sujeto». Si la bitácora es del negocio entero (por ejemplo la temperatura del depósito), destildá la casilla de arriba."
            />

            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Crear bitácora
            </button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
