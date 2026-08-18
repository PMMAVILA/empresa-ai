import Link from "next/link";
import Ambient from "./Ambient";
import { Icon, IconSprite, type IconName } from "./Icon";

export type OrgSection =
  | "nucleo"
  | "consola"
  | "customers"
  | "suppliers"
  | "products"
  | "transactions"
  | "inventory"
  | "documents"
  | "photos"
  | "audit"
  | "tasks"
  | "alerts"
  | "reports"
  | "preferences"
  | "settings"
  | "locations";

const NAV: { key: OrgSection; icon: IconName; label: string; path: string }[] = [
  { key: "nucleo", icon: "core", label: "Núcleo", path: "" },
  { key: "consola", icon: "bolt", label: "Consola", path: "/chat" },
  { key: "customers", icon: "users", label: "Clientes", path: "/customers" },
  { key: "suppliers", icon: "truck", label: "Proveedores", path: "/suppliers" },
  { key: "products", icon: "box", label: "Productos", path: "/products" },
  { key: "transactions", icon: "flow", label: "Transacciones", path: "/transactions" },
  { key: "inventory", icon: "layers", label: "Inventario", path: "/inventory" },
  { key: "documents", icon: "file", label: "Documentos", path: "/documents" },
  { key: "photos", icon: "image", label: "Fotos", path: "/photos" },
  { key: "audit", icon: "shield", label: "Auditoría", path: "/audit" },
  // Rutas de los Pasos 19-22: el riel las tiene que conocer o quedan
  // accesibles sólo por URL.
  { key: "tasks", icon: "check", label: "Tareas", path: "/tasks" },
  { key: "alerts", icon: "alert", label: "Alertas", path: "/alerts" },
  { key: "reports", icon: "trend", label: "Reportes", path: "/reports" },
  { key: "preferences", icon: "cog", label: "Preferencias", path: "/preferences" },
  // Paso 23 (Freemium): plan y uso de la organización.
  { key: "settings", icon: "layout", label: "Plan", path: "/settings" },
  // Paso 27: sedes/sucursales — solo relevante para organizaciones
  // con más de un local (ej. Amaranta Perfumería), pero el riel es
  // el mismo para todas.
  { key: "locations", icon: "grip", label: "Sedes", path: "/locations" },
];

/**
 * Cromo compartido de las pantallas de una organización: riel de
 * navegación, barra superior y capa de ambiente.
 *
 * En pantallas chicas el riel pasa a ser una barra inferior con los
 * primeros cinco destinos (el máximo que admite una bottom-nav antes
 * de volverse ilegible); el resto queda accesible desde el Núcleo.
 */
export default function OrgShell({
  orgId,
  orgName,
  section,
  email,
  deniedViews,
  children,
}: {
  orgId: string;
  orgName: string;
  section: OrgSection;
  email?: string;
  /** Vistas por rol (control maestro, Parte B) — ítems del riel a
   *  ocultar para el rol de quien mira. `nucleo` nunca se filtra. */
  deniedViews?: string[];
  children: React.ReactNode;
}) {
  const initials = (email ?? "?").slice(0, 2).toUpperCase();
  const visibleNav = deniedViews?.length
    ? NAV.filter((n) => n.key === "nucleo" || !deniedViews.includes(n.key))
    : NAV;

  return (
    <>
      <IconSprite />
      <Ambient />

      <div className="relative z-10 grid min-h-dvh grid-cols-1 md:grid-cols-[76px_1fr]">
        <nav
          aria-label="Secciones de la organización"
          className="rail fixed inset-x-0 bottom-0 z-40 h-auto w-full flex-row justify-around border-r-0 border-t px-3 py-2 md:sticky md:inset-auto md:h-dvh md:w-auto md:flex-col md:justify-start md:border-r md:border-t-0 md:px-0 md:py-4"
        >
          <Link
            href="/dashboard"
            className="mark hidden no-underline md:grid"
            aria-label="Mis organizaciones"
          >
            N
          </Link>
          {visibleNav.map((n, i) => (
            <Link
              key={n.key}
              href={`/dashboard/org/${orgId}${n.path}`}
              className={`nav-btn no-underline ${i >= 5 ? "hidden md:grid" : ""}`}
              data-tip={n.label}
              aria-current={section === n.key ? "page" : undefined}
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
              aria-label="Mis organizaciones"
            >
              <Icon name="back" size={14} />
            </Link>
            <div className="pill min-w-0">
              <span className="org-dot" />
              <span className="truncate font-semibold">{orgName}</span>
            </div>
            <div className="flex-1" />
            <div
              className="flex h-11 w-11 flex-none items-center justify-center rounded-xl border text-xs font-bold"
              style={{
                background: "linear-gradient(135deg,var(--ghost),#12283D)",
                borderColor: "rgba(111,168,220,.35)",
                color: "#CFE6FA",
                fontFamily: "var(--font-display)",
              }}
              title={email}
            >
              {initials}
            </div>
          </header>

          <main className="px-4 pb-32 pt-6 md:px-6 md:pb-12">{children}</main>
        </div>
      </div>
    </>
  );
}
