import Link from "next/link";
import Ambient from "./Ambient";
import { Icon, IconSprite, type IconName } from "./Icon";
import MoreNav, { type MoreNavGroup } from "./MoreNav";
import OrgSwitcher from "./OrgSwitcher";
import AccountMenu from "./AccountMenu";
import { createClient } from "@/lib/supabase/server";

export type OrgSection =
  | "nucleo"
  | "consola"
  | "customers"
  | "suppliers"
  | "products"
  | "transactions"
  | "ventas"
  | "campaigns"
  | "bitacoras"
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

type NavItem = { key: OrgSection; icon: IconName; label: string; path: string };

/**
 * Los diecinueve destinos, agrupados por para qué se entra a cada uno.
 *
 * La lista era plana y creció de nueve a dieciséis: dejó de ser una
 * lista y pasó a ser un menú, y un menú necesita grupos. Con dieciséis
 * ítems de 46px el riel pedía 956px de alto y ya no entraba en una
 * ventana normal (de ahí el `overflow-y:auto` defensivo del Paso 27,
 * que resolvía el síntoma).
 */
const GRUPOS: { label: string; items: NavItem[] }[] = [
  {
    label: "Núcleo",
    items: [
      { key: "nucleo", icon: "core", label: "Núcleo", path: "" },
      { key: "consola", icon: "bolt", label: "Consola", path: "/chat" },
    ],
  },
  {
    label: "Operación",
    items: [
      { key: "ventas", icon: "tag", label: "Ventas", path: "/ventas" },
      { key: "transactions", icon: "flow", label: "Transacciones", path: "/transactions" },
      { key: "campaigns", icon: "bolt", label: "Campañas", path: "/campaigns" },
      { key: "customers", icon: "users", label: "Clientes", path: "/customers" },
      { key: "suppliers", icon: "truck", label: "Proveedores", path: "/suppliers" },
      { key: "products", icon: "box", label: "Productos", path: "/products" },
      { key: "inventory", icon: "layers", label: "Inventario", path: "/inventory" },
      { key: "bitacoras", icon: "clipboard", label: "Bitácoras", path: "/bitacoras" },
      { key: "documents", icon: "file", label: "Documentos", path: "/documents" },
      { key: "photos", icon: "image", label: "Fotos", path: "/photos" },
    ],
  },
  {
    label: "Inteligencia",
    items: [
      { key: "tasks", icon: "check", label: "Tareas", path: "/tasks" },
      { key: "alerts", icon: "alert", label: "Alertas", path: "/alerts" },
      { key: "reports", icon: "trend", label: "Reportes", path: "/reports" },
    ],
  },
  {
    label: "Configuración",
    // Un solo destino: Plan, Equipo, Sedes, Preferencias y Auditoría
    // son pestañas de la misma pantalla (ver SettingsTabs). Ocupaban
    // cuatro casilleros del riel al mismo nivel que Clientes o
    // Inventario — cosas que se tocan una vez cada varios meses
    // compitiendo con las de todos los días.
    items: [{ key: "settings", icon: "cog", label: "Configuración", path: "/settings" }],
  },
];

/** Vistas que ahora son pestañas de Configuración. Si el rol de quien
 *  mira tiene denegada `settings` pero alguna de estas permitida, el
 *  riel apunta a la primera que sí puede ver — si no, no habría forma
 *  de llegar a ella. */
const PESTANAS_CONFIG: { key: OrgSection; path: string }[] = [
  { key: "settings", path: "/settings" },
  { key: "locations", path: "/locations" },
  { key: "preferences", path: "/preferences" },
  { key: "audit", path: "/audit" },
];

const NAV: NavItem[] = GRUPOS.flatMap((g) => g.items);

/**
 * Los cuatro que se usan a diario y quedan fijos en la barra inferior.
 * El quinto lugar es "Más", que abre el resto (ver MoreNav).
 */
const FIJOS_MOVIL: OrgSection[] = ["nucleo", "consola", "ventas", "customers"];

/**
 * Cromo compartido de las pantallas de una organización: riel de
 * navegación, barra superior y capa de ambiente.
 *
 * En pantallas chicas el riel pasa a ser una barra inferior con cuatro
 * destinos fijos —con etiqueta de texto, porque sin mouse no hay
 * globos de ayuda y un icono mudo es un icono que nadie toca— más un
 * botón "Más" con todo el resto.
 */
export default async function OrgShell({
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
  // Los dos menús de la barra superior necesitan datos de nivel de
  // cuenta, no de esta organización. Se traen acá y no en cada página
  // porque OrgShell lo usan las dieciséis.
  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getClaims();
  const userId = sesion?.claims?.sub as string | undefined;

  const [{ data: membresias }, { data: esControlMaestro }] = await Promise.all([
    // Bug real reportado por el usuario: el selector de organizaciones
    // mostraba cada negocio repetido tantas veces como miembros
    // tuviera. Faltaba este `.eq("user_id")`.
    //
    // La policy de lectura de organization_members es
    // `private.is_org_member(organization_id)`: deja ver a TODOS los
    // miembros de las organizaciones a las que uno pertenece, que es
    // lo que necesita la pantalla de Equipo. Sin filtrar por usuario,
    // esta consulta traía una fila por cada miembro de cada
    // organización, y el join a organizations repetía el nombre en
    // cada una. Con dos personas por negocio se veía como un detalle
    // raro; con ocho, la lista era ilegible.
    supabase
      .from("organization_members")
      .select("organizations(id, name)")
      .eq("user_id", userId ?? ""),
    supabase.rpc("am_i_platform_admin"),
  ]);

  // Una organización archivada conserva la fila de membresía pero el
  // join da null (la policy de organizations exige deleted_at is
  // null) — mismo filtro que /dashboard.
  const orgs = (membresias ?? [])
    .map((m: any) => m.organizations)
    .filter(Boolean) as { id: string; name: string }[];

  const permitido = (key: OrgSection) =>
    key === "nucleo" || !deniedViews?.includes(key);

  const visibleNav = NAV.filter((n) => permitido(n.key));
  const fijos = visibleNav.filter((n) => FIJOS_MOVIL.includes(n.key));

  // Riel de escritorio: los mismos grupos, ya filtrados por rol.
  const configPermitida = PESTANAS_CONFIG.find((t) => permitido(t.key));
  // Las pantallas de configuración siguen declarando su propia sección
  // (`preferences`, `audit`, …) porque sus rutas no cambiaron, pero en
  // el riel las representa un único ítem: sin esto, estando en
  // Preferencias no se marcaba nada como activo.
  const enConfig = PESTANAS_CONFIG.some((t) => t.key === section);
  const activo = (n: NavItem) =>
    n.key === "settings" ? enConfig : section === n.key;
  const resolverPath = (n: NavItem) =>
    n.key === "settings" ? (configPermitida?.path ?? n.path) : n.path;

  const gruposVisibles = GRUPOS.map((g) => ({
    label: g.label,
    items: g.items.filter((n) =>
      n.key === "settings" ? !!configPermitida : permitido(n.key)
    ),
  })).filter((g) => g.items.length > 0);

  // El resto va a la hoja de "Más". Se calcula desde los grupos para
  // que la hoja conserve la misma agrupación que el riel.
  const restoAgrupado: MoreNavGroup[] = GRUPOS.map((g) => ({
    label: g.label,
    items: g.items
      .filter((n) =>
        n.key === "settings"
          ? !!configPermitida
          : permitido(n.key) && !FIJOS_MOVIL.includes(n.key)
      )
      .map((n) => ({
        href: `/dashboard/org/${orgId}${resolverPath(n)}`,
        icon: n.icon,
        label: n.label,
        current: activo(n),
      })),
  })).filter((g) => g.items.length > 0);

  return (
    <>
      <IconSprite />
      <Ambient />

      <div className="relative z-10 grid min-h-dvh grid-cols-1 md:grid-cols-[188px_1fr]">
        {/* Riel de escritorio, agrupado y con etiquetas */}
        <nav
          aria-label="Secciones de la organización"
          className="rail rail-grouped sticky top-0 z-40 hidden h-dvh flex-col justify-start border-r md:flex"
        >
          <Link
            href="/dashboard"
            className="mark grid no-underline"
            aria-label="Mis organizaciones"
          >
            N
          </Link>
          {gruposVisibles.map((g) => (
            <section key={g.label}>
              {/* Un grupo de un solo ítem que se llama igual que el
                  grupo no necesita rótulo: sería "CONFIGURACIÓN" sobre
                  "Configuración". */}
              {!(g.items.length === 1 && g.items[0].label === g.label) && (
                <p className="rail-group-label">{g.label}</p>
              )}
              {g.items.map((n) => (
                <Link
                  key={n.key}
                  href={`/dashboard/org/${orgId}${resolverPath(n)}`}
                  className="rail-link no-underline"
                  aria-current={activo(n) ? "page" : undefined}
                >
                  <Icon name={n.icon} size={16} />
                  {n.label}
                </Link>
              ))}
            </section>
          ))}
        </nav>

        {/* Barra inferior de móvil */}
        <nav
          aria-label="Secciones de la organización"
          className="dock md:hidden"
        >
          {fijos.map((n) => (
            <Link
              key={n.key}
              href={`/dashboard/org/${orgId}${n.path}`}
              className="nav-btn nav-btn-labeled no-underline"
              aria-current={section === n.key ? "page" : undefined}
            >
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </Link>
          ))}
          {restoAgrupado.length > 0 && <MoreNav groups={restoAgrupado} />}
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
            <OrgSwitcher orgId={orgId} orgName={orgName} orgs={orgs} />
            <div className="flex-1" />
            <AccountMenu email={email} esControlMaestro={!!esControlMaestro} />
          </header>

          <main className="px-4 pb-32 pt-6 md:px-6 md:pb-12">{children}</main>
        </div>
      </div>
    </>
  );
}
