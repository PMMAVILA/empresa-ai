import Link from "next/link";
import Ambient from "./Ambient";
import { Icon, IconSprite, type IconName } from "./Icon";

export type AdminSection = "orgs" | "users" | "tasks";

const NAV: { key: AdminSection; icon: IconName; label: string; path: string }[] = [
  { key: "orgs", icon: "shield", label: "Organizaciones", path: "" },
  { key: "users", icon: "users", label: "Usuarios", path: "/users" },
  { key: "tasks", icon: "check", label: "Tareas", path: "/tasks" },
];

/**
 * Cromo del control maestro de plataforma — mismo esqueleto que
 * OrgShell (riel + barra superior + capa de ambiente), pero con
 * acento spark/rojo en vez de amber: esto no es una organización,
 * es la vista de plataforma completa, y conviene que se note a
 * simple vista que "acá se puede romper todo" (ver `--spark` en
 * globals.css). Antes esta sección tenía su propio Tailwind por
 * defecto (gris sobre blanco) totalmente desconectado del resto de
 * la app — reportado por el usuario ("se va con el tema antiguo").
 */
export default function AdminShell({
  active,
  children,
}: {
  active: AdminSection;
  children: React.ReactNode;
}) {
  return (
    <>
      <IconSprite />
      <Ambient />

      <div className="relative z-10 grid min-h-dvh grid-cols-1 md:grid-cols-[76px_1fr]">
        <nav
          aria-label="Secciones del control maestro"
          className="rail fixed inset-x-0 bottom-0 z-40 h-auto w-full flex-row justify-around border-r-0 border-t px-3 py-2 md:sticky md:inset-auto md:h-dvh md:w-auto md:flex-col md:justify-start md:border-r md:border-t-0 md:px-0 md:py-4"
        >
          <Link
            href="/dashboard"
            className="mark hidden no-underline md:grid"
            aria-label="Volver a mis organizaciones"
            style={{
              background:
                "radial-gradient(circle at 50% 42%, var(--nucleus), var(--spark) 55%, #6b0f00 100%)",
            }}
          >
            N
          </Link>
          {NAV.map((n) => (
            <Link
              key={n.key}
              href={`/admin${n.path}`}
              className="nav-btn no-underline"
              data-tip={n.label}
              aria-current={active === n.key ? "page" : undefined}
            >
              <Icon name={n.icon} />
            </Link>
          ))}
        </nav>

        <div className="min-w-0">
          <header className="topbar">
            <Link
              href="/dashboard"
              className="pill no-underline md:hidden"
              aria-label="Volver a mis organizaciones"
            >
              <Icon name="back" size={14} />
            </Link>
            <div className="pill min-w-0">
              <span
                className="org-dot"
                style={{ background: "var(--spark)", boxShadow: "0 0 10px var(--spark)" }}
              />
              <span className="truncate font-semibold">Control maestro</span>
            </div>
            <div className="flex-1" />
          </header>

          <main className="px-4 pb-32 pt-6 md:px-6 md:pb-12">{children}</main>
        </div>
      </div>
    </>
  );
}
