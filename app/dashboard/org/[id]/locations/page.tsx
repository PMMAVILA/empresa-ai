import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { createLocation, deleteLocation } from "./actions";

export default async function LocationsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "locations");

  const { data: locations } = await supabase
    .from("locations")
    .select("id, name, address")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="locations" email={user.email} deniedViews={deniedViews}>
      <PageHead
        title="SEDES"
        description="Locales físicos de la organización — el inventario y las ventas pueden separarse por sede."
      />
      <SettingsTabs orgId={params.id} active="locations" deniedViews={deniedViews} />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${locations?.length ?? 0} sedes`} icon="grip">
          {locations && locations.length > 0 ? (
            <div className="rows">
              {locations.map((l) => (
                <div key={l.id} className="row">
                  <div className="row-main">
                    <div className="row-t">{l.name}</div>
                    <div className="row-s">{l.address || "Sin dirección"}</div>
                  </div>
                  <DeleteButton
                    action={deleteLocation.bind(null, params.id, l.id)}
                    confirmText={`¿Borrar la sede "${l.name}"?`}
                    compact
                  />
                </div>
              ))}
            </div>
          ) : (
            <Empty>
              Todavía no hay sedes cargadas — si tu negocio funciona en un solo
              local, no hace falta crear ninguna (el inventario y las ventas
              siguen funcionando igual, sin sede).
            </Empty>
          )}
        </Panel>

        <Panel title="Nueva sede" icon="grip">
          <form action={createLocation.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Nombre" name="name" required placeholder="Sede San Isidro" />
            <Field label="Dirección" name="address" placeholder="Av. Javier Prado 1234" />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Agregar sede</button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
