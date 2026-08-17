import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import Field from "@/components/Field";
import { createPost } from "./actions";

const CATEGORY_LABELS: Record<string, string> = {
  comercio: "Comercio",
  restaurantes: "Restaurantes",
  servicios: "Servicios",
  construccion: "Construcción",
  tecnologia: "Tecnología",
  salud: "Salud",
  agro: "Agro",
  otro: "Otro",
};

const TYPE_LABELS: Record<string, string> = {
  question: "Pregunta",
  recommendation: "Recomendación",
  experience: "Experiencia",
};

export default async function CommunityPage(
  props: {
    searchParams: Promise<{ error?: string; category?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  let q = supabase
    .from("community_posts")
    .select("id, category, type, title, author_name, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (searchParams.category) q = q.eq("category", searchParams.category);

  const { data: posts } = await q;

  // Miniatura: la primera imagen (position 0) de cada post, si tiene.
  const postIds = (posts ?? []).map((p) => p.id);
  const { data: thumbs } = postIds.length
    ? await supabase
        .from("community_post_images")
        .select("post_id, image_path")
        .in("post_id", postIds)
        .eq("position", 0)
    : { data: [] as { post_id: string; image_path: string }[] };
  const thumbByPost = new Map(
    (thumbs ?? []).map((t) => [
      t.post_id,
      supabase.storage.from("community-images").getPublicUrl(t.image_path).data.publicUrl,
    ])
  );

  return (
    <>
      <IconSprite />
      <Ambient />

      <main className="relative z-10 mx-auto w-full max-w-2xl px-5 py-10">
        <Link href="/dashboard" className="label mb-4 inline-flex items-center gap-1.5 no-underline">
          <Icon name="back" size={13} />
          Mis organizaciones
        </Link>

        <PageHead
          title="COMUNIDAD EMPRESARIAL"
          description="Preguntas, recomendaciones y experiencias entre negocios — separado de los datos privados de tu organización."
        />
        <ErrorBanner message={searchParams.error} />

        <div className="flex flex-col gap-4">
          <Panel title="Publicar" icon="bolt">
            <form action={createPost} className="relative z-10 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Categoría"
                  name="category"
                  options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))}
                  defaultValue="otro"
                />
                <Field
                  label="Tipo"
                  name="type"
                  options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))}
                  defaultValue="question"
                />
              </div>
              <Field label="Título" name="title" required placeholder="Ej. ¿Quién les vende empaques biodegradables?" />
              <Field label="Contenido" name="body" required>
                <textarea
                  id="f-body"
                  name="body"
                  required
                  rows={3}
                  className="min-h-[44px] w-full text-sm"
                  placeholder="Contá el detalle — nunca compartas datos privados de tu organización acá."
                />
              </Field>
              <div className="flex flex-col gap-1.5">
                <label className="label" htmlFor="f-images">
                  Fotos (opcional, hasta 4)
                </label>
                <input
                  id="f-images"
                  name="images"
                  type="file"
                  accept="image/*"
                  multiple
                  className="text-sm"
                />
              </div>
              <button type="submit" className="btn-hud btn-hud-primary self-start">
                <Icon name="send" size={15} />
                Publicar
              </button>
            </form>
          </Panel>

          <Panel
            title="Publicaciones recientes"
            icon="users"
            action={
              searchParams.category ? (
                <Link href="/dashboard/community" className="row-s no-underline">
                  Ver todas
                </Link>
              ) : undefined
            }
          >
            <div className="relative z-10 mb-3 flex flex-wrap gap-1.5">
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <Link
                  key={value}
                  href={`/dashboard/community?category=${value}`}
                  className={`pill no-underline text-xs ${searchParams.category === value ? "font-semibold" : ""}`}
                >
                  {label}
                </Link>
              ))}
            </div>

            {!posts || posts.length === 0 ? (
              <Empty>Todavía no hay publicaciones acá — sé el primero.</Empty>
            ) : (
              <div className="rows">
                {posts.map((p) => (
                  <Link key={p.id} href={`/dashboard/community/${p.id}`} className="row no-underline">
                    {thumbByPost.get(p.id) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbByPost.get(p.id)}
                        alt=""
                        className="h-12 w-12 flex-none rounded-lg object-cover"
                      />
                    )}
                    <div className="row-main">
                      <div className="row-t">{p.title}</div>
                      <p className="row-s">
                        {TYPE_LABELS[p.type]} · {CATEGORY_LABELS[p.category]} · {p.author_name}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </main>
    </>
  );
}
