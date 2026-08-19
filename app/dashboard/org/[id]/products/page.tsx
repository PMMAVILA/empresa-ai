import Link from "next/link";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createProduct } from "./actions";

export default async function ProductsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "products");

  const { data: products } = await supabase
    .from("products")
    .select("id, name, sku, price, cost")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="products" email={user.email} deniedViews={deniedViews}>
      <PageHead title="PRODUCTOS" description="Qué vendés y a qué precio." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={`${products?.length ?? 0} productos`} icon="box">
          {products && products.length > 0 ? (
            <div className="rows">
              {products.map((p) => (
                <Link
                  key={p.id}
                  href={`/dashboard/org/${params.id}/products/${p.id}`}
                  className="row no-underline"
                >
                  <div className="row-main">
                    <div className="row-t">{p.name}</div>
                    <div className="row-s">{p.sku || "Sin SKU"}</div>
                  </div>
                  <div className="row-v pos">{p.price != null ? `$${p.price}` : "—"}</div>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>Todavía no hay productos. Cargá el primero con el formulario de al lado.</Empty>
          )}
        </Panel>

        <Panel title="Nuevo producto" icon="box">
          <form action={createProduct.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Nombre" name="name" required placeholder="Caño PVC 110mm" />
            <Field label="SKU" name="sku" placeholder="PVC-110" hint="Código interno, opcional." />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Precio" name="price" type="number" step="0.01" placeholder="0.00" />
              <Field label="Costo" name="cost" type="number" step="0.01" placeholder="0.00" />
            </div>
            <Field
              label="Stock mínimo"
              name="min_stock"
              type="number"
              step="0.01"
              placeholder="Sin alerta"
              hint="Te avisa cuando queden estas unidades o menos. Vacío = no avisar."
            />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Agregar producto</button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
