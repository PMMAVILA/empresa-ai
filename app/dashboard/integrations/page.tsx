import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { disconnectGoogle, updateSignature } from "./actions";
import SignatureEditor from "./SignatureEditor";

export default async function IntegrationsPage(
  props: {
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  const [{ data: integration }, { data: profile }] =
    await Promise.all([
      supabase
        .from("user_integrations")
        .select("email")
        .eq("user_id", userId)
        .eq("provider", "google")
        .single(),
      supabase.from("profiles").select("email_signature").eq("id", userId).single(),
    ]);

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
          title="CUENTAS CONECTADAS"
          description="Lo que el asistente puede leer y enviar en tu nombre."
        />
        <ErrorBanner message={searchParams.error} />

        <div className="flex flex-col gap-4">
          <Panel title="Gmail y Calendar" icon="bolt">
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="row-t">{integration ? "Conectado" : "Sin conectar"}</p>
                <p className="row-s">
                  {integration
                    ? integration.email
                    : "El asistente todavía no puede leer tu correo ni tu agenda."}
                </p>
              </div>

              {integration ? (
                <form action={disconnectGoogle}>
                  <button type="submit" className="btn-hud">Desconectar</button>
                </form>
              ) : (
                <a href="/api/auth/google/connect" className="btn-hud btn-hud-primary no-underline">
                  Conectar con Google
                </a>
              )}
            </div>
          </Panel>


          <Panel title="Firma de correo" icon="file">
            <div className="relative z-10">
              <SignatureEditor
                userId={userId}
                initialValue={profile?.email_signature ?? ""}
                action={updateSignature}
              />
            </div>
          </Panel>
        </div>
      </main>
    </>
  );
}
