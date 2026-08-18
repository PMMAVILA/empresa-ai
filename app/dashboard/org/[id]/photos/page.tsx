import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { uploadPhoto, updatePhoto, deletePhoto } from "./actions";

export default async function PhotosPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "photos");

  const { data: photos } = await supabase
    .from("photos")
    .select("id, file_path, description, created_at")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false });

  const photosWithUrls = await Promise.all(
    (photos ?? []).map(async (p) => {
      const { data: signed } = await supabase.storage
        .from("photos")
        .createSignedUrl(p.file_path, 300);
      return { ...p, signedUrl: signed?.signedUrl ?? null };
    })
  );

  const visibles = photosWithUrls.filter((p) => p.signedUrl);

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="photos" email={user.email} deniedViews={deniedViews}>
      <PageHead title="FOTOS" description="Obras, productos, comprobantes." />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        <Panel title={`${visibles.length} fotos`} icon="image">
          {visibles.length > 0 ? (
            <div className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibles.map((p) => (
                <figure key={p.id} className="flex flex-col gap-2 rounded-lg border p-2">
                  <a href={p.signedUrl!} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.signedUrl!}
                      alt={p.description || "Foto sin descripción"}
                      loading="lazy"
                      className="h-36 w-full rounded-md border object-cover"
                    />
                  </a>
                  <form
                    action={updatePhoto.bind(null, params.id, p.id)}
                    className="flex items-center gap-2"
                  >
                    <label className="sr-only" htmlFor={`d-${p.id}`}>Descripción de la foto</label>
                    <input
                      id={`d-${p.id}`}
                      name="description"
                      placeholder="Descripción"
                      defaultValue={p.description ?? ""}
                      className="min-h-[40px] min-w-0 flex-1 text-xs"
                    />
                    <button type="submit" className="icon-btn" style={{ width: 36, height: 36, borderRadius: 9 }} aria-label="Guardar descripción">
                      ✓
                    </button>
                  </form>
                  <DeleteButton
                    action={deletePhoto.bind(null, params.id, p.id)}
                    confirmText="¿Eliminar esta foto? Esta acción no se puede deshacer."
                    compact
                  />
                </figure>
              ))}
            </div>
          ) : (
            <Empty>Todavía no hay fotos. Subí la primera con el formulario de al lado.</Empty>
          )}
        </Panel>

        <Panel title="Subir foto" icon="image">
          <form action={uploadPhoto.bind(null, params.id)} className="relative z-10 flex flex-col gap-3">
            <Field label="Imagen" name="file" type="file" required />
            <Field
              label="Descripción"
              name="description"
              placeholder="Obra Belgrano, avance de agosto"
              hint="Ayuda a encontrarla después y describe la imagen para lectores de pantalla."
            />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Subir foto</button>
          </form>
        </Panel>
      </div>
    </OrgShell>
  );
}
