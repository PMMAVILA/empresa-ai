import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { guardarDatosFiscales, guardarCredencialesEmisor } from "./actions";

export default async function FacturacionPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "settings");

  const [{ data: datos }, { data: emisor }] = await Promise.all([
    supabase
      .from("organizations")
      .select("name, ruc, razon_social, nombre_comercial, domicilio_fiscal")
      .eq("id", params.id)
      .maybeSingle(),
    // Nunca devuelve el token: sólo si está configurado y con qué
    // proveedor (migración 0053).
    supabase.rpc("estado_emisor", { org_id: params.id }),
  ]);

  const estado = (Array.isArray(emisor) ? emisor[0] : emisor) as
    | { configurado: boolean; proveedor: string; es_prueba: boolean; actualizado: string }
    | null
    | undefined;

  const sinRuc = !datos?.ruc;

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="settings"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead
        title="FACTURACIÓN"
        description="Los datos que salen impresos en cada boleta y factura, y la credencial con la que este negocio emite ante SUNAT."
      />
      <SettingsTabs orgId={params.id} active="facturacion" deniedViews={deniedViews} />
      <ErrorBanner message={searchParams.error} />

      {searchParams.ok && (
        <p className="row-s relative z-10 mb-3" style={{ color: "var(--profit)" }}>
          {searchParams.ok}
        </p>
      )}

      {sinRuc && (
        <p className="row-s relative z-10 mb-4" style={{ color: "var(--amber)" }}>
          Sin RUC cargado no se pueden emitir boletas ni facturas. Las notas de
          venta y los tickets sí funcionan, pero no tienen valor tributario.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Datos del emisor" icon="file">
          <form
            action={guardarDatosFiscales.bind(null, params.id)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field
              label="Razón social"
              name="razon_social"
              defaultValue={datos?.razon_social ?? ""}
              placeholder="AMARANTA PERFUMERIA S.A.C."
              hint="Como figura en la ficha RUC. Es lo que va arriba del comprobante."
            />
            <Field
              label="RUC"
              name="ruc"
              defaultValue={datos?.ruc ?? ""}
              placeholder="20601295254"
              hint="Once dígitos. Se valida el dígito verificador antes de guardar."
            />
            <Field
              label="Nombre comercial"
              name="nombre_comercial"
              defaultValue={datos?.nombre_comercial ?? ""}
              placeholder={datos?.name ?? "Amaranta Perfumería"}
              hint="Con el que lo conoce la gente, si es distinto de la razón social."
            />
            <Field
              label="Dirección de facturación"
              name="domicilio_fiscal"
              defaultValue={datos?.domicilio_fiscal ?? ""}
              placeholder="Av. Javier Prado Este 1234, San Isidro"
              hint="El domicilio fiscal declarado ante SUNAT."
            />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">
              Guardar datos
            </button>
          </form>
        </Panel>

        <Panel title="Emisor electrónico" icon="bolt">
          <div className="relative z-10 flex flex-col gap-3">
            <p className="row-s">
              Cada empresa se da de alta en su proveedor (PSE) con su propio RUC y
              recibe su propia credencial. Esta clave es de {org.name} y no se
              comparte con ninguna otra organización.
            </p>

            <div className="rows">
              <div className="row">
                <div className="row-main">
                  <div className="row-t">
                    {estado?.configurado ? "Configurado" : "Sin configurar"}
                  </div>
                  <div className="row-s">
                    {estado?.configurado
                      ? `${estado.proveedor}${estado.es_prueba ? " · en modo de pruebas" : ""}`
                      : "Los comprobantes quedan pendientes de envío hasta que se cargue."}
                  </div>
                </div>
              </div>
            </div>

            {estado?.configurado && estado.es_prueba && (
              <p className="row-s" style={{ color: "var(--amber)" }}>
                En modo de pruebas los comprobantes no existen para SUNAT. Destildá
                la casilla cuando pases a producción.
              </p>
            )}

            <form
              action={guardarCredencialesEmisor.bind(null, params.id)}
              className="flex flex-col gap-3 border-t pt-3"
              style={{ borderColor: "var(--line)" }}
            >
              <Field
                label="URL del proveedor"
                name="api_url"
                type="url"
                placeholder="https://api.nubefact.com/api/v1/..."
                hint="La que te da el proveedor al dar de alta la cuenta. La de pruebas es distinta de la de producción."
              />
              <Field
                label="Token"
                name="api_token"
                placeholder={estado?.configurado ? "•••••••• (dejalo vacío para no cambiarlo)" : ""}
                hint="Queda guardado en el servidor y no se vuelve a mostrar acá ni se manda al navegador. Dejarlo vacío conserva el que ya está."
              />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="es_prueba" value="1" defaultChecked={estado?.es_prueba ?? true} />
                Modo de pruebas
              </label>
              <button type="submit" className="btn-hud btn-hud-primary self-start">
                Guardar credencial
              </button>
            </form>

            <p className="row-s">
              Sólo el dueño o un admin pueden cambiar esto.
            </p>
          </div>
        </Panel>
      </div>
    </OrgShell>
  );
}
