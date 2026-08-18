import { redirect } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { updateSupplier, deleteSupplier } from "../actions";

export default async function SupplierDetailPage(
  props: {
    params: Promise<{ id: string; supplierId: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "suppliers");

  const { data: supplier } = await supabase
    .from("suppliers")
    .select("id, name, email, phone, tax_id, address")
    .eq("id", params.supplierId)
    .single();

  if (!supplier) {
    redirect(`/dashboard/org/${params.id}/suppliers`);
  }

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="suppliers" email={user.email} deniedViews={deniedViews}>
      <PageHead title={supplier.name} description="Editar proveedor" />
      <ErrorBanner message={searchParams.error} />

      <div className="max-w-xl">
        <Panel title="Datos del proveedor" icon="truck">
          <form
            action={updateSupplier.bind(null, params.id, params.supplierId)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field label="Nombre" name="name" required defaultValue={supplier.name} />
            <Field label="Email" name="email" type="email" defaultValue={supplier.email} />
            <Field label="Teléfono" name="phone" type="tel" defaultValue={supplier.phone} />
            <Field label="RUC / DNI" name="tax_id" defaultValue={supplier.tax_id} />
            <Field label="Dirección" name="address" defaultValue={supplier.address} />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Guardar cambios</button>
          </form>

          <div className="relative z-10 mt-5 border-t pt-4">
            <p className="label mb-2">Zona de riesgo</p>
            <DeleteButton
              action={deleteSupplier.bind(null, params.id, params.supplierId)}
              confirmText={`¿Eliminar a ${supplier.name}? Esta acción no se puede deshacer.`}
              label="Eliminar proveedor"
            />
          </div>
        </Panel>
      </div>
    </OrgShell>
  );
}
