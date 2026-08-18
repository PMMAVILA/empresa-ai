import { redirect } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { updateCustomer, deleteCustomer } from "../actions";

export default async function CustomerDetailPage(
  props: {
    params: Promise<{ id: string; customerId: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "customers");

  const { data: customer } = await supabase
    .from("customers")
    .select("id, name, email, phone, tax_id, address")
    .eq("id", params.customerId)
    .single();

  if (!customer) {
    redirect(`/dashboard/org/${params.id}/customers`);
  }

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="customers" email={user.email} deniedViews={deniedViews}>
      <PageHead title={customer.name} description="Editar cliente" />
      <ErrorBanner message={searchParams.error} />

      <div className="max-w-xl">
        <Panel title="Datos del cliente" icon="users">
          <form
            action={updateCustomer.bind(null, params.id, params.customerId)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field label="Nombre" name="name" required defaultValue={customer.name} />
            <Field label="Email" name="email" type="email" defaultValue={customer.email} />
            <Field label="Teléfono" name="phone" type="tel" defaultValue={customer.phone} />
            <Field label="RUC / DNI" name="tax_id" defaultValue={customer.tax_id} />
            <Field label="Dirección" name="address" defaultValue={customer.address} />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Guardar cambios</button>
          </form>

          <div className="relative z-10 mt-5 border-t pt-4">
            <p className="label mb-2">Zona de riesgo</p>
            <DeleteButton
              action={deleteCustomer.bind(null, params.id, params.customerId)}
              confirmText={`¿Eliminar a ${customer.name}? Esta acción no se puede deshacer.`}
              label="Eliminar cliente"
            />
          </div>
        </Panel>
      </div>
    </OrgShell>
  );
}
