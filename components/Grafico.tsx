/**
 * Gráficos en SVG a mano.
 *
 * Sin librería de charts a propósito: las dos que se usan acá son una
 * serie de tiempo y unas barras, y cualquier paquete que las dibuje
 * pesa más que toda esta pantalla y trae su propio tema de colores que
 * después hay que pelear para que respete el del proyecto. Acá los
 * colores salen de las mismas variables CSS que el resto, así que el
 * gráfico cambia con el tema sin hacer nada.
 *
 * Son componentes de servidor: no hay estado ni interacción, se
 * renderizan con el HTML y no cuestan JavaScript en el cliente.
 */

const fmt = (n: number) =>
  new Intl.NumberFormat("es-PE", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export interface PuntoSerie {
  etiqueta: string;
  valor: number;
  /** Segunda serie opcional, para superponer egresos sobre ingresos. */
  valor2?: number;
}

/**
 * Serie de tiempo. Dibuja el área bajo la curva porque a esta escala
 * (noventa puntos en cuatrocientos píxeles) la línea sola casi no se
 * ve.
 */
export function SerieTiempo({
  datos,
  alto = 160,
  etiqueta = "Ingresos",
  etiqueta2,
}: {
  datos: PuntoSerie[];
  alto?: number;
  etiqueta?: string;
  etiqueta2?: string;
}) {
  if (datos.length < 2) {
    return <p className="row-s relative z-10">Hacen falta al menos dos días para dibujar la curva.</p>;
  }

  const ancho = 640;
  const pad = { arriba: 8, abajo: 18, izq: 4, der: 4 };
  const areaAlto = alto - pad.arriba - pad.abajo;
  const areaAncho = ancho - pad.izq - pad.der;

  const maximo = Math.max(
    1,
    ...datos.map((d) => Math.max(d.valor, d.valor2 ?? 0))
  );

  const x = (i: number) => pad.izq + (i / (datos.length - 1)) * areaAncho;
  const y = (v: number) => pad.arriba + areaAlto - (v / maximo) * areaAlto;

  const linea = (campo: (d: PuntoSerie) => number) =>
    datos.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(campo(d)).toFixed(1)}`).join(" ");

  const area = `${linea((d) => d.valor)} L${x(datos.length - 1).toFixed(1)},${(
    pad.arriba + areaAlto
  ).toFixed(1)} L${x(0).toFixed(1)},${(pad.arriba + areaAlto).toFixed(1)} Z`;

  // Sólo se rotulan los extremos y el medio: con noventa fechas
  // encimadas no se lee ninguna.
  const marcas = [0, Math.floor((datos.length - 1) / 2), datos.length - 1];

  return (
    <div className="relative z-10">
      <svg
        viewBox={`0 0 ${ancho} ${alto}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height: alto }}
        role="img"
        aria-label={`${etiqueta} por día, máximo ${fmt(maximo)}`}
      >
        <path d={area} fill="var(--amber)" opacity="0.14" />
        <path
          d={linea((d) => d.valor)}
          fill="none"
          stroke="var(--amber)"
          strokeWidth="1.75"
          vectorEffect="non-scaling-stroke"
        />
        {etiqueta2 && (
          <path
            d={linea((d) => d.valor2 ?? 0)}
            fill="none"
            stroke="var(--spark)"
            strokeWidth="1.25"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      <div className="flex justify-between text-[10px]" style={{ color: "var(--ink-3)" }}>
        {marcas.map((i) => (
          <span key={i}>{datos[i].etiqueta}</span>
        ))}
      </div>

      <div className="mt-1 flex gap-4 text-[11px]" style={{ color: "var(--ink-3)" }}>
        <span>
          <span
            className="mr-1 inline-block h-2 w-2 rounded-full align-middle"
            style={{ background: "var(--amber)" }}
          />
          {etiqueta} · máx {fmt(maximo)}
        </span>
        {etiqueta2 && (
          <span>
            <span
              className="mr-1 inline-block h-2 w-2 rounded-full align-middle"
              style={{ background: "var(--spark)" }}
            />
            {etiqueta2}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Barras horizontales. Horizontales y no verticales porque lo que se
 * compara acá siempre tiene nombre largo (un producto, una campaña,
 * una sede) y de costado la etiqueta entra sin rotarla.
 */
export function Barras({
  datos,
  formato = fmt,
}: {
  datos: { etiqueta: string; valor: number; nota?: string }[];
  formato?: (n: number) => string;
}) {
  if (datos.length === 0) {
    return <p className="row-s relative z-10">Sin datos en este período.</p>;
  }

  const maximo = Math.max(1, ...datos.map((d) => d.valor));

  return (
    <div className="relative z-10 flex flex-col gap-2">
      {datos.map((d) => (
        <div key={d.etiqueta}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate">{d.etiqueta}</span>
            <span className="tabular-nums" style={{ color: "var(--ink-2)" }}>
              {formato(d.valor)}
            </span>
          </div>
          <div className="bar">
            <i style={{ width: `${Math.max(2, (d.valor / maximo) * 100)}%` }} />
          </div>
          {d.nota && (
            <div className="text-[11px]" style={{ color: "var(--ink-3)" }}>
              {d.nota}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
