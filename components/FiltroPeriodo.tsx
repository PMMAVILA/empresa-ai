import type { PeriodType } from "@/lib/reports/periods";

export type Option = { id: string; name: string };

export const PERIODOS: { value: PeriodType; label: string }[] = [
  { value: "daily", label: "Hoy" },
  { value: "weekly", label: "Últimos 7 días" },
  { value: "monthly", label: "Este mes" },
  { value: "quarterly", label: "Últimos 3 meses" },
  { value: "annual", label: "Este año" },
  { value: "custom", label: "Personalizado" },
];

/**
 * Barra de filtros compartida entre Transacciones y Reportes.
 *
 * Es un `<form method="get">` a propósito, sin JavaScript: el estado
 * del filtro vive en la URL, así que el reporte que alguien está
 * mirando se puede pegar en un chat y el otro ve exactamente lo mismo.
 * También sobrevive a recargar la página, que era lo que se perdía
 * cuando esto era estado de React.
 *
 * Las fechas de "personalizado" quedan siempre visibles en vez de
 * aparecer al elegir el preset: mostrarlas y ocultarlas necesita
 * cliente, y dos campos de más pesan menos que un componente cliente
 * en una pantalla que ya carga tablas.
 */
export default function FiltroPeriodo({
  action,
  periodo,
  desde,
  hasta,
  sede,
  locations = [],
  children,
}: {
  action: string;
  periodo: PeriodType;
  desde?: string;
  hasta?: string;
  sede?: string;
  locations?: Option[];
  /** Controles propios de la pantalla (por ejemplo el tipo de movimiento). */
  children?: React.ReactNode;
}) {
  return (
    <form
      method="get"
      action={action}
      className="mb-4 flex flex-wrap items-end gap-3 relative z-10"
    >
      <div className="flex flex-col gap-1.5">
        <label className="label" htmlFor="f-periodo">
          Período
        </label>
        <select id="f-periodo" name="periodo" defaultValue={periodo}>
          {PERIODOS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="label" htmlFor="f-desde">
          Desde
        </label>
        <input id="f-desde" name="desde" type="date" defaultValue={desde ?? ""} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="label" htmlFor="f-hasta">
          Hasta
        </label>
        <input id="f-hasta" name="hasta" type="date" defaultValue={hasta ?? ""} />
      </div>

      {locations.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label className="label" htmlFor="f-sede">
            Sede
          </label>
          <select id="f-sede" name="sede" defaultValue={sede ?? ""}>
            <option value="">Todas</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {children}

      <button type="submit" className="btn-hud btn-hud-primary">
        Aplicar
      </button>
    </form>
  );
}
