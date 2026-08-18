import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createSupplier } from "./actions";

export default async function SuppliersPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "suppliers");

  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("id, name, email, phone, tax_id, address")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="suppliers" email={user.email} deniedViews={deniedViews}>
      <PageHead title="PROVEEDORES" description="A quién le comprás." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${suppliers?.length ?? 0} proveedores`} icon="truck">
          {suppliers && suppliers.length > 0 ? (
            <div className="rows">
              {suppliers.map((c) => (
                <Link
                  key={c.id}
                  href={`/dashboard/org/${params.id}/suppliers/${c.id}`}
                  className="row no-underline"
                >
                  <div className="row-main">
                    <div className="row-t">{c.name}</div>
                    <div className="row-s">
                      {[c.email, c.phone, c.tax_id].filter(Boolean).join(" · ") || "Sin datos de contacto"}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>Todavía no hay proveedores. Cargá el primero con el formulario de al lado.</Empty>
          )}
        </Panel>

        <Panel title="Nuevo proveedor" icon="truck">
          <form action={createSupplier.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Nombre" name="name" required placeholder="Distribuidora Sur" />
            <Field label="Email" name="email" type="email" placeholder="contacto@empresa.com" />
            <Field label="Teléfono" name="phone" type="tel" placeholder="+54 11 5555-5555" />
            <Field label="RUC / DNI" name="tax_id" placeholder="20-12345678-9" />
            <Field label="Dirección" name="address" placeholder="Av. Belgrano 1234" />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Agregar proveedor</button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
