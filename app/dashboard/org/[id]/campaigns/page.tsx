import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { money } from "@/lib/money";
import { createCampaign, toggleCampaign } from "./actions";

const DIAS = [
  { v: 1, l: "Lu" },
  { v: 2, l: "Ma" },
  { v: 3, l: "Mi" },
  { v: 4, l: "Ju" },
  { v: 5, l: "Vi" },
  { v: 6, l: "Sá" },
  { v: 7, l: "Do" },
];

type Campana = {
  id: string;
  name: string;
  kind: string;
  value: number;
  starts_on: string | null;
  ends_on: string | null;
  weekdays: number[] | null;
  min_amount: number | null;
  active: boolean;
};

/** "10% de descuento", "S/ 5 por unidad", "a S/ 80 la unidad". */
function comoSeLee(c: Campana) {
  if (c.kind === "percent") return `${(Number(c.value) * 100).toFixed(0)}% de descuento`;
  if (c.kind === "fixed_amount") return `${money(Number(c.value))} menos por unidad`;
  return `a ${money(Number(c.value))} la unidad`;
}

/** Vigencia en una línea, en castellano y no en fechas sueltas. */
function comoSeLeeLaVigencia(c: Campana) {
  const partes: string[] = [];

  if (c.starts_on && c.ends_on) partes.push(`del ${c.starts_on} al ${c.ends_on}`);
  else if (c.starts_on) partes.push(`desde el ${c.starts_on}`);
  else if (c.ends_on) partes.push(`hasta el ${c.ends_on}`);
  else partes.push("permanente");

  if (c.weekdays && c.weekdays.length > 0 && c.weekdays.length < 7) {
    partes.push(
      "sólo " + c.weekdays.map((d) => DIAS.find((x) => x.v === d)?.l ?? d).join(", ")
    );
  }

  if (c.min_amount) partes.push(`compra mínima ${money(Number(c.min_amount))}`);

  return partes.join(" · ");
}

export default async function CampaignsPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "campaigns");

  const [{ data: campanas }, { data: locations }, { data: products }] = await Promise.all([
    supabase
      .from("campaigns")
      .select("id, name, kind, value, starts_on, ends_on, weekdays, min_amount, active")
      .eq("organization_id", params.id)
      .order("active", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("locations").select("id, name").eq("organization_id", params.id).order("name"),
    supabase
      .from("products")
      .select("id, name")
      .eq("organization_id", params.id)
      .order("name")
      .limit(200),
  ]);

  const ids = (campanas ?? []).map((c) => c.id);
  const { data: codigos } = ids.length
    ? await supabase
        .from("campaign_codes")
        .select("campaign_id, code, kind, max_uses, used_count, active")
        .in("campaign_id", ids)
    : { data: [] };

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="campaigns"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="CAMPAÑAS"
        description="Promociones que se aplican solas al cargar una venta. Cada descuento queda anotado con la campaña que lo causó — de ahí sale poder medir cuánto costó y cuánto trajo cada una."
      />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${campanas?.length ?? 0} campañas`} icon="tag">
          {campanas && campanas.length > 0 ? (
            <div className="rows">
              {campanas.map((c) => {
                const suyos = (codigos ?? []).filter((k) => k.campaign_id === c.id);
                return (
                  <div key={c.id} className="row">
                    <div className="row-main">
                      <div className="row-t">
                        {c.name}
                        {!c.active && <span className="text-xs opacity-60"> · pausada</span>}
                      </div>
                      <div className="row-s">
                        {comoSeLee(c as Campana)} — {comoSeLeeLaVigencia(c as Campana)}
                      </div>
                      {suyos.length > 0 && (
                        <div className="row-s">
                          {suyos.map((k) => (
                            <code key={k.code} className="mr-2">
                              {k.code}
                              {k.max_uses ? ` (${k.used_count}/${k.max_uses})` : ""}
                              {k.active === false ? " ✕" : ""}
                            </code>
                          ))}
                        </div>
                      )}
                    </div>
                    <form action={toggleCampaign.bind(null, params.id, c.id, c.active)}>
                      <button type="submit" className="btn-hud">
                        {c.active ? "Pausar" : "Reactivar"}
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty>
              Todavía no hay campañas. Mientras no haya ninguna, las ventas se
              cargan a precio de lista y nada cambia.
            </Empty>
          )}
        </Panel>

        <Panel title="Nueva campaña" icon="tag">
          <form
            action={createCampaign.bind(null, params.id)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field label="Nombre" name="name" required placeholder="Martes de 2x1" />

            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Tipo"
                name="kind"
                options={[
                  { value: "percent", label: "Porcentaje" },
                  { value: "fixed_amount", label: "Monto por unidad" },
                  { value: "fixed_price", label: "Precio especial" },
                ]}
              />
              <Field
                label="Valor"
                name="value"
                type="number"
                step="0.01"
                required
                hint="Porcentaje: 10 = 10%. Monto o precio: en soles."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Desde" name="starts_on" type="date" hint="Vacío = sin fecha de inicio." />
              <Field label="Hasta" name="ends_on" type="date" hint="Vacío = permanente." />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="label">Días de la semana</span>
              <div className="flex flex-wrap gap-2">
                {DIAS.map((d) => (
                  <label key={d.v} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" name="weekdays" value={d.v} />
                    {d.l}
                  </label>
                ))}
              </div>
              <span className="row-s">Sin marcar ninguno, aplica todos los días.</span>
            </div>

            <Field
              label="Compra mínima"
              name="min_amount"
              type="number"
              step="0.01"
              hint="Sobre el total de la venta, no de la línea. Vacío = sin mínimo."
            />

            {locations && locations.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="label">Sedes</span>
                <div className="flex flex-wrap gap-3">
                  {locations.map((l) => (
                    <label key={l.id} className="flex items-center gap-1 text-sm">
                      <input type="checkbox" name="location_ids" value={l.id} />
                      {l.name}
                    </label>
                  ))}
                </div>
                <span className="row-s">Sin marcar ninguna, aplica en todas.</span>
              </div>
            )}

            {products && products.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <label className="label" htmlFor="f-product_ids">
                  Productos
                </label>
                <select id="f-product_ids" name="product_ids" multiple size={5}>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <span className="row-s">Sin seleccionar ninguno, aplica a todo el catálogo.</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Código (opcional)"
                name="code"
                placeholder="MGR-SANISIDRO"
                hint="Si la campaña lleva código, sin dictarlo no se aplica."
              />
              <Field
                label="Tipo de código"
                name="code_kind"
                options={[
                  { value: "general", label: "General" },
                  { value: "referral", label: "Referido" },
                  { value: "manager", label: "De encargado" },
                ]}
              />
            </div>

            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Crear campaña
            </button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
