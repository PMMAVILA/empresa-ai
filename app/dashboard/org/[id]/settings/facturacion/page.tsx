import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { updateFiscalData, saveSunatCredentials } from "./actions";

/**
 * Facturación electrónica SUNAT (docs/plan-facturacion-sunat.md,
 * Día 6). Datos fiscales de la empresa + credenciales SUNAT
 * (usuario/clave SOL, certificado digital) — sin esto,
 * lib/sunat/directo.ts no puede emitir nada, y hasta ahora no había
 * ninguna pantalla para cargarlo.
 *
 * Solo owner/admin ve esta pestaña (organization_sunat_credentials
 * tiene RLS admin-only desde el Día 1 — un miembro sin ese rol ni
 * siquiera podría leer la fila).
 */
export default async function FacturacionPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "settings");

  const { data: members } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", params.id)
    .eq("user_id", user.sub)
    .maybeSingle();
  const isAdmin = members?.role === "owner" || members?.role === "admin";

  const [{ data: fiscal }, { data: credenciales }] = await Promise.all([
    supabase
      .from("organizations")
      .select("ruc, razon_social, nombre_comercial, domicilio_fiscal, ubigueo, departamento, provincia, distrito")
      .eq("id", params.id)
      .single(),
    isAdmin
      ? supabase
          .from("organization_sunat_credentials")
          .select("ambiente, sol_usuario, certificado_pfx_cifrado, certificado_vence_el, updated_at")
          .eq("organization_id", params.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const fiscalCompleto = !!(
    fiscal?.ruc &&
    fiscal?.razon_social &&
    fiscal?.ubigueo &&
    fiscal?.departamento &&
    fiscal?.provincia &&
    fiscal?.distrito
  );
  const certificadoCargado = !!credenciales?.certificado_pfx_cifrado;

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="settings" email={user.email} deniedViews={deniedViews}>
      <PageHead
        title="FACTURACIÓN ELECTRÓNICA"
        description="Datos fiscales y credenciales SUNAT — sin esto, no se puede emitir ningún comprobante."
      />
      <SettingsTabs orgId={params.id} active="facturacion" deniedViews={deniedViews} />
      <ErrorBanner message={searchParams.error} />

      {!isAdmin ? (
        <p className="relative z-10 py-3 text-sm" style={{ color: "var(--ink-3)" }}>
          Solo owner/admin puede ver y configurar esto.
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Panel title="Datos fiscales de la empresa" icon="file">
            <p className="row-s relative z-10 mb-2">
              {fiscalCompleto
                ? "✅ Completos — se pueden emitir comprobantes."
                : "⚠️ Incompletos — falta al menos un campo, no se puede emitir todavía."}
            </p>
            <form
              action={updateFiscalData.bind(null, params.id)}
              className="relative z-10 flex flex-col gap-3"
            >
              <Field label="RUC (11 dígitos)" name="ruc" defaultValue={fiscal?.ruc} required minLength={11} />
              <Field label="Razón social" name="razon_social" defaultValue={fiscal?.razon_social} required />
              <Field label="Nombre comercial (opcional)" name="nombre_comercial" defaultValue={fiscal?.nombre_comercial} />
              <Field label="Domicilio fiscal" name="domicilio_fiscal" defaultValue={fiscal?.domicilio_fiscal} required />
              <Field
                label="Ubigeo (6 dígitos — buscalo en sunat.gob.pe/cl-at-ittramite/)"
                name="ubigueo"
                defaultValue={fiscal?.ubigueo}
                required
                minLength={6}
                placeholder="150101"
              />
              <Field label="Departamento" name="departamento" defaultValue={fiscal?.departamento} required placeholder="LIMA" />
              <Field label="Provincia" name="provincia" defaultValue={fiscal?.provincia} required placeholder="LIMA" />
              <Field label="Distrito" name="distrito" defaultValue={fiscal?.distrito} required placeholder="LIMA" />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">
                Guardar datos fiscales
              </button>
            </form>
          </Panel>

          <Panel title="Credenciales SUNAT" icon="shield">
            <p className="row-s relative z-10 mb-2">
              {credenciales
                ? `Usuario SOL configurado: ${credenciales.sol_usuario} (ambiente ${credenciales.ambiente}). ` +
                  (certificadoCargado
                    ? "✅ Certificado digital cargado."
                    : "⚠️ Falta subir el certificado digital.")
                : "Sin configurar todavía."}
            </p>
            <form
              action={saveSunatCredentials.bind(null, params.id)}
              className="relative z-10 flex flex-col gap-3"
            >
              <Field
                label="Ambiente"
                name="ambiente"
                defaultValue={credenciales?.ambiente ?? "beta"}
                options={[
                  { value: "beta", label: "Beta (pruebas)" },
                  { value: "produccion", label: "Producción" },
                ]}
              />
              <Field label="Usuario SOL" name="sol_usuario" defaultValue={credenciales?.sol_usuario} required />
              <Field
                label={credenciales ? "Clave SOL (dejar vacío para no cambiarla)" : "Clave SOL"}
                name="sol_clave"
                type="password"
                required={!credenciales}
                hint="Se cifra antes de guardarse — nunca queda en texto plano en la base."
              />
              <Field
                label={certificadoCargado ? "Reemplazar certificado (.pfx) — opcional" : "Certificado digital (.pfx)"}
                name="certificado"
              >
                <input
                  id="f-certificado"
                  name="certificado"
                  type="file"
                  accept=".pfx,.p12"
                  required={!certificadoCargado}
                  className="min-h-[44px] w-full text-sm"
                />
              </Field>
              <Field
                label="Contraseña del certificado"
                name="certificado_clave"
                type="password"
                hint="Solo hace falta si estás subiendo un certificado nuevo."
              />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">
                Guardar credenciales
              </button>
            </form>
          </Panel>
        </div>
      )}
    </OrgShell>
  );
}
