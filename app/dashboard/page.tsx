import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite } from "@/components/Icon";
import { signOut, createOrganization } from "./actions";

export default async function DashboardPage() {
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
            <form action={createOrganization} className="mt-3 flex flex-col gap-2">
              <label className="label" htmlFor="org-name">
                Nueva organización
              </label>
              <div className="flex gap-2">
                <input
                  id="org-name"
                  name="name"
                  placeholder="Nombre de la organización"
                  required
                  className="min-h-[44px] flex-1 text-sm"
                />
                <button type="submit" className="btn-hud btn-hud-primary">
                  Crear
                </button>
              </div>
            </form>
          </details>
        </section>

        <Link
          href="/dashboard/integrations"
          className="btn-hud w-full no-underline"
        >
          <Icon name="bolt" size={15} />
          Cuentas conectadas (Gmail / Calendar)
        </Link>

        <Link
          href="/dashboard/community"
          className="btn-hud w-full no-underline"
        >
          <Icon name="users" size={15} />
          Comunidad empresarial
        </Link>

        {isPlatformAdmin && (
          // Exclusivo del control maestro de la plataforma — antes solo
          // se llegaba a /admin tecleando la URL a mano. Mismo criterio
          // de gate que showAiOnboarding: la RPC am_i_platform_admin ya
          // resuelta arriba.
          <Link
            href="/admin"
            className="btn-hud w-full no-underline"
            style={{ borderColor: "rgba(255,176,32,.35)", color: "var(--amber)" }}
          >
            <Icon name="core" size={15} />
            Control maestro
          </Link>
        )}
      </main>
    </>
  );
}
