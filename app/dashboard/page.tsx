import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { ErrorBanner } from "@/components/Page";
import { signOut, createOrganization } from "./actions";

export default async function DashboardPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  const [{ data: rawMemberships }, { data: isPlatformAdmin }, { data: pendingRequests }] =
    await Promise.all([
      supabase
        .from("organization_members")
        .select("role, organizations(id, name)")
        .eq("user_id", user.sub),
      supabase.rpc("am_i_platform_admin"),
      supabase.rpc("my_pending_owner_requests"),
    ]);

  // Bug real encontrado en vivo al agregar soft-delete de organizaciones
  // (control maestro, ver README): la fila de organization_members
  // sigue existiendo aunque la organización esté archivada — el join
  // embebido de abajo la devuelve en null porque la policy SELECT de
  // organizations ahora exige deleted_at is null. Sin este filtro, el
  // .map() de abajo explotaba con "Cannot read properties of null".
  const memberships = (rawMemberships ?? []).filter((m) => m.organizations);
  const isOwnerAnywhere = memberships.some((m: any) => m.role === "owner");
  const hasPendingRequest = (pendingRequests ?? []).length > 0;

  // Bug real reportado por el usuario: "Empezar con IA" es a propósito
  // "solo la primera vez" (ver más abajo), pero el control maestro
  // termina con membresías por diseño (se une a organizaciones ajenas
  // para verlas por dentro — Parte A del control maestro) sin que eso
  // signifique que ya tiene SU propio negocio armado. Para ese perfil,
  // y para cualquiera que ya sea owner de otra organización (puede
  // querer arrancar un segundo negocio), el onboarding con IA queda
  // siempre disponible. Para alguien sin ninguna organización todavía,
  // se oculta mientras tenga una solicitud pendiente — para no
  // acumular pedidos duplicados (ver bug de "el panochon" x6).
  const showAiOnboarding =
    !!isPlatformAdmin || isOwnerAnywhere || (memberships.length === 0 && !hasPendingRequest);

  return (
    <>
      <IconSprite />
      <Ambient />

      <main className="relative z-10 mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-5 py-10">
        <ErrorBanner message={searchParams.error} />
        <header className="flex flex-wrap items-end gap-4">
          <div className="flex-1">
            <h1 className="stage-title">EMPRESA AI</h1>
            <p className="mt-1.5 text-sm" style={{ color: "var(--ink-2)" }}>
              {user.email}
            </p>
          </div>
          <form action={signOut}>
            <button type="submit" className="btn-hud">
              Cerrar sesión
            </button>
          </form>
        </header>

        <section className="w">
          <header className="w-head">
            <span className="w-icon">
              <Icon name="core" size={14} />
            </span>
            <span className="label flex-1">Mis organizaciones</span>
          </header>

          {hasPendingRequest && (
            // Desde la migración 0040 la revisión del control maestro
            // ya no bloquea: el negocio se usa desde el momento en que
            // se crea y aparece en la lista de arriba. Este aviso pasa
            // a ser informativo — antes decía "está esperando la
            // aprobación", que era lo único que veía alguien recién
            // llegado y no tenía nada que abrir.
            <div className="relative z-10 mb-3 flex flex-col gap-1 rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: "rgba(111,168,220,.3)", background: "rgba(46,90,136,.12)" }}>
              {(pendingRequests ?? []).map((r: any) => (
                <p key={r.request_id}>
                  <strong>"{r.org_name}"</strong> ya está activo y lo podés usar.
                  Queda una revisión de rutina de la plataforma, sin nada que
                  hagas de tu lado.
                </p>
              ))}
            </div>
          )}

          {memberships.length > 0 ? (
            <div className="rows">
              {memberships.map((m: any) => (
                <Link
                  key={m.organizations.id}
                  href={`/dashboard/org/${m.organizations.id}`}
                  className="row no-underline"
                >
                  <span className="org-dot" />
                  <div className="row-main">
                    <div className="row-t">{m.organizations.name}</div>
                  </div>
                  <span className="row-v cool">{m.role}</span>
                </Link>
              ))}
            </div>
          ) : !hasPendingRequest ? (
            <p className="relative z-10 py-3 text-sm" style={{ color: "var(--ink-3)" }}>
              Todavía no tenés ninguna organización.
            </p>
          ) : null}

          {showAiOnboarding && (
            // Onboarding conversacional (sección 35 de la spec): "no
            // obligar al usuario a completar 30 formularios" — esta es
            // la opción principal, el form manual queda chico debajo
            // para quien prefiera saltear la charla. Solo la primera
            // vez para un usuario normal; siempre disponible para el
            // control maestro (ver arriba).
            <Link
              href="/dashboard/onboarding"
              className="btn-hud btn-hud-primary relative z-10 mt-3 w-full no-underline"
            >
              <Icon name="bolt" size={15} />
              Empezar con IA
            </Link>
          )}

          <details className="relative z-10 mt-4 border-t pt-4">
            <summary className="label cursor-pointer">O creála manualmente</summary>
            {/* Los datos fiscales se piden acá y no después: un negocio
                que ya vende pero no puede emitir una boleta porque le
                falta el RUC es un estado incómodo y evitable. Son
                opcionales para no frenar a quien todavía no formalizó,
                pero están a la vista desde el principio. */}
            <form action={createOrganization} className="mt-3 flex flex-col gap-2">
              <label className="label" htmlFor="org-name">
                Nombre de la organización
              </label>
              <input
                id="org-name"
                name="name"
                placeholder="Amaranta Perfumería"
                required
                className="min-h-[44px] text-sm"
              />

              <label className="label mt-2" htmlFor="org-razon">
                Razón social
              </label>
              <input
                id="org-razon"
                name="razon_social"
                placeholder="AMARANTA PERFUMERIA S.A.C."
                className="min-h-[44px] text-sm"
              />

              <label className="label mt-2" htmlFor="org-ruc">
                RUC
              </label>
              <input
                id="org-ruc"
                name="ruc"
                inputMode="numeric"
                placeholder="20601295254"
                className="min-h-[44px] text-sm"
              />

              <label className="label mt-2" htmlFor="org-domicilio">
                Dirección de facturación
              </label>
              <input
                id="org-domicilio"
                name="domicilio_fiscal"
                placeholder="Av. Javier Prado Este 1234, San Isidro"
                className="min-h-[44px] text-sm"
              />

              <p className="row-s mt-1">
                La razón social, el RUC y la dirección salen impresos en cada
                boleta y factura. Se pueden completar después desde
                Configuración, pero sin RUC no se puede emitir.
              </p>

              <button type="submit" className="btn-hud btn-hud-primary mt-2">
                Crear organización
              </button>
            </form>
          </details>
        </section>

        {/* Los tres accesos que vivían acá —Cuentas conectadas,
            Comunidad y Control maestro— se sacaron: esta pantalla es
            "elegí un negocio", y todo lo demás ya está adentro. Las
            cuentas conectadas son una pestaña de Configuración de cada
            organización; el control maestro se alcanza desde el menú
            de la cuenta, que es donde vive lo de nivel de plataforma. */}
      </main>
    </>
  );
}
