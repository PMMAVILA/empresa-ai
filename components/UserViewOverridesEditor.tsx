import type { OrgSection } from "./OrgShell";

// Mismas 15 vistas de ViewPermissionsEditor, sin "nucleo".
const VIEWS: { key: Exclude<OrgSection, "nucleo">; label: string }[] = [
  { key: "consola", label: "Consola" },
  { key: "customers", label: "Clientes" },
  { key: "suppliers", label: "Proveedores" },
  { key: "products", label: "Productos" },
  { key: "ventas", label: "Ventas" },
  { key: "transactions", label: "Transacciones" },
  { key: "campaigns", label: "Campañas" },
  { key: "inventory", label: "Inventario" },
  { key: "bitacoras", label: "Bitácoras" },
  { key: "documents", label: "Documentos" },
  { key: "photos", label: "Fotos" },
  { key: "audit", label: "Auditoría" },
  { key: "tasks", label: "Tareas" },
  { key: "alerts", label: "Alertas" },
  { key: "reports", label: "Reportes" },
  { key: "preferences", label: "Preferencias" },
  { key: "settings", label: "Plan" },
  { key: "locations", label: "Sedes" },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  manager: "Manager",
  accountant: "Contador/a",
  employee: "Empleado/a",
  viewer: "Solo lectura",
};

export type OverrideMember = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  agent_code: string | null;
  role: string;
};

type State = "inherit" | "deny" | "allow";

// hereda → denegada → permitida → vuelve a hereda.
const NEXT: Record<State, State> = { inherit: "deny", deny: "allow", allow: "inherit" };

/**
 * Control maestro Parte C: excepciones de vista por USUARIO, encima
 * de la matriz por rol (ViewPermissionsEditor). `members` ya viene
 * filtrado por la búsqueda (?q=, resuelta server-side en la propia
 * página, mismo patrón sin JS que la búsqueda de /documents) — acá
 * solo se dibuja. `owner` nunca aparece en `members` (se filtra
 * antes, igual que en ViewPermissionsEditor).
 */
export default function UserViewOverridesEditor({
  members,
  roleDenied,
  overrides,
  action,
}: {
  members: OverrideMember[];
  /** view_key denegados por rol (para saber qué hereda cada quien). */
  roleDenied: Record<string, Set<string>>;
  /** "userId:viewKey" → allowed. Ausencia = hereda del rol. */
  overrides: Map<string, boolean>;
  action: (userId: string, viewKey: string, next: State) => Promise<void>;
}) {
  if (members.length === 0) {
    return (
      <p className="relative z-10 py-3 text-sm" style={{ color: "var(--ink-3)" }}>
        Nadie coincide con esa búsqueda.
      </p>
    );
  }

  return (
    <div className="relative z-10 flex flex-col gap-2">
      {members.map((m) => {
        const denied = roleDenied[m.role] ?? new Set<string>();
        return (
          <details key={m.user_id} className="border-t pt-3" style={{ borderColor: "var(--line)" }}>
            <summary className="label cursor-pointer">
              {m.full_name || m.email || "Sin nombre"}
              {m.agent_code ? ` · ${m.agent_code}` : ""} · {ROLE_LABELS[m.role] ?? m.role}
            </summary>
            <div className="mt-3 flex flex-col gap-1">
              {VIEWS.map((v) => {
                const key = `${m.user_id}:${v.key}`;
                const hasOverride = overrides.has(key);
                const state: State = hasOverride
                  ? overrides.get(key)
                    ? "allow"
                    : "deny"
                  : "inherit";
                const inheritsDenied = denied.has(v.key);
                const next = NEXT[state];

                let label: string;
                let style: React.CSSProperties;
                if (state === "allow") {
                  label = "Permitida";
                  style = {
                    background: "linear-gradient(135deg, var(--amber), var(--orange))",
                    border: "1px solid transparent",
                    color: "#2a1400",
                  };
                } else if (state === "deny") {
                  label = "Denegada";
                  style = {
                    background: "rgba(255,61,31,.14)",
                    border: "1px solid rgba(255,61,31,.4)",
                    color: "var(--spark)",
                  };
                } else {
                  label = inheritsDenied ? "Hereda: denegada" : "Hereda: permitida";
                  style = {
                    background: "transparent",
                    border: "1px solid var(--line-lit)",
                    color: "var(--ink-3)",
                  };
                }

                return (
                  <form
                    key={v.key}
                    action={action.bind(null, m.user_id, v.key, next)}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="row-s">{v.label}</span>
                    <button
                      type="submit"
                      className="rounded-md px-2.5 py-1 text-[10px]"
                      style={{ ...style, fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}
                    >
                      {label}
                    </button>
                  </form>
                );
              })}
            </div>
          </details>
        );
      })}
    </div>
  );
}
