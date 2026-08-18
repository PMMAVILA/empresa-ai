import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createCustomer } from "./actions";

export default async function CustomersPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "customers");

  const { data: customers } = await supabase
    .from("customers")
    .select("id, name, email, phone, tax_id, address")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="customers" email={user.email} deniedViews={deniedViews}>
      <PageHead title="CLIENTES" description="A quién le vendés." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${customers?.length ?? 0} clientes`} icon="users">
          {customers && customers.length > 0 ? (
            <div className="rows">
              {customers.map((c) => (
                <Link
                  key={c.id}
                  href={`/dashboard/org/${params.id}/customers/${c.id}`}
                  className="row no-underline"
                >
                  <div className="row-main">
                    <div className="row-t">{c.name}</div>
                    <div className="row-s">
                      {[c.email, c.phone, c.tax_id, c.address].filter(Boolean).join(" · ") || "Sin datos de contacto"}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>Todavía no hay clientes. Cargá el primero con el formulario de al lado.</Empty>
          )}
        </Panel>

        <Panel title="Nuevo cliente" icon="users">
          <form action={createCustomer.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Nombre" name="name" required placeholder="Constructora Belgrano" />
            <Field label="Email" name="email" type="email" placeholder="contacto@empresa.com" />
            <Field label="Teléfono" name="phone" type="tel" placeholder="+54 11 5555-5555" />
            <Field label="RUC / DNI" name="tax_id" placeholder="20-12345678-9" />
            <Field label="Dirección" name="address" placeholder="Av. Belgrano 1234" />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Agregar cliente</button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
