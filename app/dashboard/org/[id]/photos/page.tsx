import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { uploadPhoto, updatePhoto, deletePhoto } from "./actions";
import { DeleteButton } from "@/components/DeleteButton";

export default async function PhotosPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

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

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Fotos</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          {photosWithUrls.map((p) =>
            p.signedUrl ? (
              <div key={p.id} className="flex flex-col gap-1">
                <a href={p.signedUrl} target="_blank">
                  <img
                    src={p.signedUrl}
                    alt={p.description ?? ""}
                    className="w-full h-32 object-cover rounded border"
                  />
                </a>
                <form action={updatePhoto.bind(null, params.id, p.id)} className="flex gap-1">
                  <input
                    name="description"
                    placeholder="Descripción"
                    defaultValue={p.description ?? ""}
                    className="border rounded px-2 py-1 text-xs flex-1"
                  />
                  <button type="submit" className="border rounded px-2 py-1 text-xs">
                    Guardar
                  </button>
                </form>
                <DeleteButton
                  action={deletePhoto.bind(null, params.id, p.id)}
                  confirmText="¿Eliminar esta foto? Esta acción no se puede deshacer."
                />
              </div>
            ) : null
          )}
        </div>
        {photosWithUrls.length === 0 && (
          <p className="text-sm text-gray-500">Todavía no hay fotos.</p>
        )}

        <form
          action={uploadPhoto.bind(null, params.id)}
          className="flex flex-col gap-2 border-t pt-3 mt-2"
        >
          <input name="file" type="file" accept="image/*" required className="text-sm" />
          <input name="description" placeholder="Descripción" className="border rounded px-3 py-2 text-sm" />
          <button type="submit" className="bg-black text-white rounded px-3 py-2 text-sm">
            Subir foto
          </button>
        </form>
      </div>
    </main>
  );
}
