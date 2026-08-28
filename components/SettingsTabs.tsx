import Link from "next/link";
import { Icon, type IconName } from "./Icon";
import type { OrgSection } from "./OrgShell";

export type SettingsTab = "plan" | "team" | "facturacion" | "locations" | "preferences" | "audit";

/**
 * Las cinco pantallas de configuración de una organización.
 *
 * `permiso` es la vista de org_view_permissions que las gobierna: Plan
 * y Equipo comparten `settings` porque son la misma potestad (quién
 * administra la organización); Sedes, Preferencias y Auditoría tienen
 * la suya, que ya existía.
 */
const TABS: {
  key: SettingsTab;
  label: string;
  icon: IconName;
  path: string;
  permiso: OrgSection;
}[] = [
  { key: "plan", label: "Plan", icon: "layout", path: "/settings", permiso: "settings" },
  { key: "team", label: "Equipo", icon: "users", path: "/settings/team", permiso: "settings" },
  { key: "facturacion", label: "Facturación", icon: "shield", path: "/settings/facturacion", permiso: "settings" },
  { key: "locations", label: "Sedes", icon: "grip", path: "/locations", permiso: "locations" },
  { key: "preferences", label: "Preferencias", icon: "cog", path: "/preferences", permiso: "preferences" },
  { key: "audit", label: "Auditoría", icon: "shield", path: "/audit", permiso: "audit" },
];

/**
 * Barra de pestañas compartida por las pantallas de configuración.
 *
 * Antes cada una ocupaba su propio casillero del riel, al mismo nivel
 * que Clientes o Inventario: cosas que se tocan una vez cada varios
 * meses compitiendo con las de todos los días. Y para quien las usa
 * son todas la misma pregunta — "¿dónde configuro esto?" — que tenía
 * cuatro respuestas distintas.
 */
export default function SettingsTabs({
  orgId,
  active,
  deniedViews,
}: {
  orgId: string;
  active: SettingsTab;
  deniedViews?: string[];
}) {
  const visibles = TABS.filter((t) => !deniedViews?.includes(t.permiso));
  if (visibles.length < 2) return null;

  return (
    <nav className="tabs" aria-label="Configuración">
      {visibles.map((t) => (
        <Link
          key={t.key}
          href={`/dashboard/org/${orgId}${t.path}`}
          className="tab no-underline"
          aria-current={t.key === active ? "page" : undefined}
        >
          <Icon name={t.icon} size={14} />
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
