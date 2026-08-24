import type { OrgSection } from "./OrgShell";

// Mismas 19 vistas de OrgShell, sin "nucleo" — nunca se puede
// restringir (es el destino del redirect cuando algo sí lo está).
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

// owner nunca figura acá — siempre ve todo (ver set_org_view_permission).
const ROLES = ["admin", "manager", "accountant", "employee", "viewer"] as const;
const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  admin: "Admin",
  manager: "Manager",
  accountant: "Contador/a",
  employee: "Empleado/a",
  viewer: "Solo lectura",
};

/**
 * Matriz de checkboxes rol × vista. Sin JS: cada celda es su propio
 * mini-form que llama `action` (ya con orgId bindeado) — clickear
 * alterna esa única celda. `denied` son los pares "role:view" hoy
 * denegados (ver admin_list_view_permissions / org_view_permissions).
 */
export default function ViewPermissionsEditor({
  denied,
  action,
}: {
  denied: Set<string>;
  action: (role: string, viewKey: string, allowed: boolean) => Promise<void>;
}) {
  return (
    <div className="relative z-10 overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className="label text-left pb-2 font-normal">Vista</th>
            {ROLES.map((r) => (
              <th key={r} className="label pb-2 px-1 font-normal">
                {ROLE_LABELS[r]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {VIEWS.map((v) => (
            <tr key={v.key} style={{ borderTop: "1px solid rgba(255,176,32,.07)" }}>
              <td className="py-1.5 pr-2">{v.label}</td>
              {ROLES.map((r) => {
                const isDenied = denied.has(`${r}:${v.key}`);
                return (
                  <td key={r} className="text-center py-1.5 px-1">
                    <form action={action.bind(null, r, v.key, isDenied)}>
                      <button
                        type="submit"
                        aria-label={`${isDenied ? "Permitir" : "Denegar"} ${v.label} para ${ROLE_LABELS[r]}`}
                        className="h-6 w-6 rounded-md transition-colors"
                        style={
                          isDenied
                            ? {
                                background: "transparent",
                                border: "1px solid var(--line-lit)",
                                color: "var(--ink-3)",
                              }
                            : {
                                background: "linear-gradient(135deg, var(--amber), var(--orange))",
                                border: "1px solid transparent",
                                color: "#2a1400",
                                boxShadow: "0 0 10px rgba(255,176,32,.35)",
                              }
                        }
                      >
                        {isDenied ? "" : "✓"}
                      </button>
                    </form>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
