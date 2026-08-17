import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { disconnectGoogle, updateSignature, connectWhatsApp, disconnectWhatsApp } from "./actions";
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

  const [{ data: integration }, { data: profile }, { data: rawMemberships }, { data: whatsapp }] =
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
        .from("whatsapp_connections")
        .select("wa_id, phone_number_id, organization_id")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

  // Mismo bug de fondo que app/dashboard/page.tsx: una organización
  // archivada (control maestro, ver README) sigue teniendo la fila de
  // membresía, pero el join embebido de organizations da null — no
  // tiene sentido ofrecer vincular WhatsApp a una organización que ya
  // no está activa.
  const memberships = (rawMemberships ?? []).filter((m) => m.organizations);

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

          <Panel title="WhatsApp" icon="send">
            <div className="relative z-10 flex flex-col gap-3">
              <p className="row-s">
                Vinculá tu número para hablarle al asistente por WhatsApp, igual que en{" "}
                <code>/dashboard/org/[id]/chat</code>. Requiere que tu número esté agregado
                como destinatario de prueba en la app de Meta (mientras no esté verificada).
              </p>

              {whatsapp ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="row-t">Conectado</p>
                    <p className="row-s">+{whatsapp.wa_id}</p>
                  </div>
                  <form action={disconnectWhatsApp}>
                    <button type="submit" className="btn-hud">Desconectar</button>
                  </form>
                </div>
              ) : (memberships?.length ?? 0) === 0 ? (
                <p className="row-s">Todavía no pertenecés a ninguna organización.</p>
              ) : (
                <form action={connectWhatsApp} className="flex flex-col gap-2">
                  {(memberships?.length ?? 0) > 1 ? (
                    <>
                      <label className="label" htmlFor="wa-org">Organización</label>
                      <select id="wa-org" name="organization_id" required className="min-h-[44px] text-sm">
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
                  <label className="label" htmlFor="wa-id">Tu número de WhatsApp (con código de país, sin +)</label>
                  <input id="wa-id" name="wa_id" required placeholder="51999999999" className="min-h-[44px] text-sm" />
                  <label className="label" htmlFor="wa-phone-id">Phone Number ID (del dashboard de Meta)</label>
                  <input id="wa-phone-id" name="phone_number_id" required className="min-h-[44px] text-sm" />
                  <button type="submit" className="btn-hud btn-hud-primary self-start">
                    Vincular WhatsApp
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
