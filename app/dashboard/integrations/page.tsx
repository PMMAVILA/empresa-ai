import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { disconnectGoogle, updateSignature, generateTelegramLink, disconnectTelegram } from "./actions";
import SignatureEditor from "./SignatureEditor";

export default async function IntegrationsPage(
  props: {
    searchParams: Promise<{ error?: string; telegram_code?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  const [{ data: integration }, { data: profile }, { data: rawMemberships }, { data: telegram }] =
    await Promise.all([
      supabase
        .from("user_integrations")
        .select("email")
        .eq("user_id", userId)
        .eq("provider", "google")
        .single(),
      supabase.from("profiles").select("email_signature").eq("id", userId).single(),
      supabase
        .from("organization_members")
        .select("organization_id, organizations(name)")
        .eq("user_id", userId),
      supabase
        .from("telegram_connections")
        .select("chat_id, organization_id")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

  // Mismo bug de fondo que app/dashboard/page.tsx: una organización
  // archivada (control maestro, ver README) sigue teniendo la fila de
  // membresía, pero el join embebido de organizations da null — no
  // tiene sentido ofrecer vincular Telegram a una organización que ya
  // no está activa.
  const memberships = (rawMemberships ?? []).filter((m) => m.organizations);

  const telegramBotUsername = process.env.TELEGRAM_BOT_USERNAME;
  const telegramLink = searchParams.telegram_code
    ? `https://t.me/${telegramBotUsername}?start=${searchParams.telegram_code}`
    : null;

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

          <Panel title="Telegram" icon="send">
            <div className="relative z-10 flex flex-col gap-3">
              <p className="row-s">
                Hablale al asistente por Telegram, igual que en{" "}
                <code>/dashboard/org/[id]/chat</code>. Gratis y sin límite de mensajes.
              </p>

              {telegram ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="row-t">Conectado</p>
                  </div>
                  <form action={disconnectTelegram}>
                    <button type="submit" className="btn-hud">Desconectar</button>
                  </form>
                </div>
              ) : (memberships?.length ?? 0) === 0 ? (
                <p className="row-s">Todavía no pertenecés a ninguna organización.</p>
              ) : telegramLink ? (
                <div className="flex flex-col gap-2">
                  <a href={telegramLink} className="btn-hud btn-hud-primary self-start no-underline">
                    Abrir Telegram y conectar
                  </a>
                  <p className="row-s">El link vence en 15 minutos. Tocá "Iniciar" apenas se abra el chat.</p>
                </div>
              ) : (
                <form action={generateTelegramLink} className="flex flex-col gap-2">
                  {(memberships?.length ?? 0) > 1 ? (
                    <>
                      <label className="label" htmlFor="tg-org">Organización</label>
                      <select id="tg-org" name="organization_id" required className="min-h-[44px] text-sm">
                        {(memberships as any[]).map((m) => {
                          const org = Array.isArray(m.organizations) ? m.organizations[0] : m.organizations;
                          return (
                            <option key={m.organization_id} value={m.organization_id}>
                              {org?.name ?? m.organization_id}
                            </option>
                          );
                        })}
                      </select>
                    </>
                  ) : (
                    <input type="hidden" name="organization_id" value={(memberships![0] as any).organization_id} />
                  )}
                  <button type="submit" className="btn-hud btn-hud-primary self-start">
                    Generar link de conexión
                  </button>
                </form>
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
