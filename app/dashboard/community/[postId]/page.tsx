import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { createReply } from "../actions";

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

export default async function CommunityPostPage(
  props: {
    params: Promise<{ postId: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  const [{ data: post }, { data: replies }, { data: images }] = await Promise.all([
    supabase
      .from("community_posts")
      .select("id, category, type, title, body, author_name, created_at")
      .eq("id", params.postId)
      .single(),
    supabase
      .from("community_replies")
      .select("id, body, author_name, created_at")
      .eq("post_id", params.postId)
      .order("created_at", { ascending: true }),
    supabase
      .from("community_post_images")
      .select("id, image_path")
      .eq("post_id", params.postId)
      .order("position", { ascending: true }),
  ]);

  if (!post) {
    redirect("/dashboard/community");
  }

  const imageUrls = (images ?? []).map(
    (img) => supabase.storage.from("community-images").getPublicUrl(img.image_path).data.publicUrl
  );

  return (
    <>
      <IconSprite />
      <Ambient />

      <main className="relative z-10 mx-auto w-full max-w-2xl px-5 py-10">
        <Link href="/dashboard/community" className="label mb-4 inline-flex items-center gap-1.5 no-underline">
          <Icon name="back" size={13} />
          Comunidad
        </Link>

        <PageHead
          title={post.title}
          description={`${TYPE_LABELS[post.type]} · ${CATEGORY_LABELS[post.category]} · ${post.author_name}`}
        />
        <ErrorBanner message={searchParams.error} />

        <div className="flex flex-col gap-4">
          <Panel title="Publicación" icon="file">
            {imageUrls.length > 0 && (
              <div
                className="relative z-10 mb-3 flex gap-2 overflow-x-auto pb-1"
                style={{ scrollSnapType: "x mandatory" }}
              >
                {imageUrls.map((url, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={i}
                    src={url}
                    alt=""
                    className="h-56 w-auto flex-none rounded-lg object-cover"
                    style={{ scrollSnapAlign: "start" }}
                  />
                ))}
              </div>
            )}
            <p className="relative z-10 whitespace-pre-wrap text-sm">{post.body}</p>
          </Panel>

          <Panel title={`Respuestas (${replies?.length ?? 0})`} icon="users">
            {!replies || replies.length === 0 ? (
              <Empty>Todavía no hay respuestas.</Empty>
            ) : (
              <div className="rows mb-3">
                {replies.map((r) => (
                  <div key={r.id} className="row">
                    <div className="row-main">
                      <p className="row-t whitespace-pre-wrap">{r.body}</p>
                      <p className="row-s">{r.author_name}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form action={createReply.bind(null, post.id)} className="relative z-10 flex flex-col gap-2">
              <textarea
                name="body"
                required
                rows={2}
                placeholder="Escribí una respuesta..."
                className="min-h-[44px] w-full text-sm"
              />
              <button type="submit" className="btn-hud btn-hud-primary self-start">
                <Icon name="send" size={15} />
                Responder
              </button>
            </form>
          </Panel>
        </div>
      </main>
    </>
  );
}
