// Paso 17 (Dashboard): gráfico de barras ingresos vs egresos por mes,
// SVG inline (sin librería — el volumen de datos es chico y esto
// evita sumar una dependencia nueva). Criterio de ui-ux-pro-max
// (chart-type "Trend Over Time" → line/bar) + accesibilidad
// (screen-reader-summary, tooltip-keyboard): cada barra lleva un
// <title> con el valor exacto, no depende solo del alto visual.
// Las barras animan con scaleY (transform, no height — compositor-
// friendly, criterio emil-design-eng) desde su propia base
// (transformBox: fill-box, no el viewport del SVG).
export function TrendChart({
  data,
}: {
  data: { label: string; income: number; expense: number }[];
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]));
  const chartHeight = 120;
  const barWidth = 14;
  const groupWidth = 44;
  const width = Math.max(1, data.length * groupWidth);

  const fmt = (n: number) =>
    new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${chartHeight + 24}`}
        className="w-full"
        style={{ minWidth: `${width}px` }}
        role="img"
        aria-label={`Ingresos y egresos de los últimos ${data.length} meses`}
      >
        <title>Tendencia de ingresos y egresos por mes</title>
        {data.map((d, i) => {
          const x = i * groupWidth;
          const incomeH = (d.income / max) * chartHeight;
          const expenseH = (d.expense / max) * chartHeight;
          return (
            <g key={d.label}>
              <rect
                x={x + 4}
                y={chartHeight - incomeH}
                width={barWidth}
                height={Math.max(incomeH, 1)}
                rx={2}
                fill="#22C55E"
                className="origin-bottom animate-grow-y"
                style={{ animationDelay: `${i * 25}ms`, transformBox: "fill-box" }}
              >
                <title>{`${d.label} — Ingresos: ${fmt(d.income)}`}</title>
              </rect>
              <rect
                x={x + 4 + barWidth + 2}
                y={chartHeight - expenseH}
                width={barWidth}
                height={Math.max(expenseH, 1)}
                rx={2}
                fill="#FF3D1F"
                className="origin-bottom animate-grow-y"
                style={{ animationDelay: `${i * 25 + 15}ms`, transformBox: "fill-box" }}
              >
                <title>{`${d.label} — Egresos: ${fmt(d.expense)}`}</title>
              </rect>
              <text
                x={x + 4 + barWidth + 1}
                y={chartHeight + 16}
                textAnchor="middle"
                fontSize="9"
                fill="currentColor"
                opacity={0.6}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex gap-4 text-xs text-gray-500 mt-1">
        <span className="flex items-center gap-1">
          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: "#22C55E" }} />
          Ingresos
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-2 h-2 rounded-sm" style={{ background: "#FF3D1F" }} />
          Egresos
        </span>
      </div>
    </div>
  );
}
