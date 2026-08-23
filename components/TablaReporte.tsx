import type { Columna, TipoColumna } from "@/lib/reports/catalogo";
import { money } from "@/lib/money";

/**
 * Tabla de un reporte, según las columnas que declara el catálogo.
 *
 * Envuelta en su propio contenedor con scroll horizontal: el detalle
 * de ventas tiene dieciséis columnas y ninguna pantalla las muestra
 * todas. Lo que no puede pasar es que el ancho de la tabla empuje al
 * resto de la página.
 */
export function formatearCelda(valor: unknown, tipo: TipoColumna): string {
  if (valor === null || valor === undefined || valor === "") return "—";

  switch (tipo) {
    case "dinero":
      return money(Number(valor));
    case "numero":
      return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(Number(valor));
    case "entero":
      return new Intl.NumberFormat("es-PE").format(Number(valor));
    case "porcentaje":
      return `${Number(valor).toFixed(1)}%`;
    case "dias":
      // "0,4 días" no dice nada; a esta escala la unidad útil son horas.
      return Number(valor) < 1
        ? `${Math.round(Number(valor) * 24)} h`
        : `${Number(valor).toFixed(1)} d`;
    case "fechahora":
      return String(valor).slice(0, 16).replace("T", " ");
    default:
      return String(valor);
  }
}

const ALINEADO_DERECHA: TipoColumna[] = ["dinero", "numero", "entero", "porcentaje", "dias"];

export default function TablaReporte({
  columnas,
  filas,
  limite = 200,
}: {
  columnas: Columna[];
  filas: Record<string, unknown>[];
  /** Cuántas filas se pintan. El archivo baja completo — la pantalla
   *  no: el detalle de un trimestre son miles de filas y el navegador
   *  se arrastra. */
  limite?: number;
}) {
  if (filas.length === 0) {
    return (
      <p className="row-s relative z-10 py-3">
        No hay datos para este período. Probá ampliar el rango o quitar el filtro de sede.
      </p>
    );
  }

  const visibles = filas.slice(0, limite);

  return (
    <div className="relative z-10">
      <div className="tabla-scroll">
        <table className="tabla">
          <thead>
            <tr>
              {columnas.map((c) => (
                <th
                  key={c.clave}
                  style={{ textAlign: ALINEADO_DERECHA.includes(c.tipo) ? "right" : "left" }}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f, i) => (
              <tr key={i}>
                {columnas.map((c) => (
                  <td
                    key={c.clave}
                    style={{ textAlign: ALINEADO_DERECHA.includes(c.tipo) ? "right" : "left" }}
                    className={ALINEADO_DERECHA.includes(c.tipo) ? "tabular-nums" : undefined}
                  >
                    {formatearCelda(f[c.clave], c.tipo)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="row-s mt-2">
        {filas.length === visibles.length
          ? `${filas.length} fila${filas.length === 1 ? "" : "s"}.`
          : `Mostrando ${visibles.length} de ${filas.length} filas — el Excel las trae todas.`}
      </p>
    </div>
  );
}
