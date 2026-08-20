import { redirect } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { updateProduct, deleteProduct } from "../actions";

export default async function ProductDetailPage(
  props: {
    params: Promise<{ id: string; productId: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "products");

  const { data: product } = await supabase
    .from("products")
    .select("id, name, sku, price, cost, min_stock")
    .eq("id", params.productId)
    .single();

  if (!product) {
    redirect(`/dashboard/org/${params.id}/products`);
  }

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="products" email={user.email} deniedViews={deniedViews}>
      <PageHead title={product.name} description="Editar producto" />
      <ErrorBanner message={searchParams.error} />

      <div className="max-w-xl">
        <Panel title="Datos del producto" icon="box">
          <form
            action={updateProduct.bind(null, params.id, params.productId)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field label="Nombre" name="name" required defaultValue={product.name} />
            <Field label="SKU" name="sku" defaultValue={product.sku} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Precio" name="price" type="number" step="0.01" defaultValue={product.price} />
              <Field label="Costo" name="cost" type="number" step="0.01" defaultValue={product.cost} />
            </div>
            <Field
              label="Stock mínimo"
              name="min_stock"
              type="number"
              step="0.01"
              defaultValue={product.min_stock}
              placeholder="Sin alerta"
              hint="Te avisa cuando queden estas unidades o menos. Vacío = no avisar."
            />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Guardar cambios</button>
          </form>

          <div className="relative z-10 mt-5 border-t pt-4">
            <p className="label mb-2">Zona de riesgo</p>
            <DeleteButton
              action={deleteProduct.bind(null, params.id, params.productId)}
              confirmText={`¿Eliminar ${product.name}? Esta acción no se puede deshacer.`}
              label="Eliminar producto"
            />
          </div>
        </Panel>
      </div>
    </OrgShell>
  );
}
