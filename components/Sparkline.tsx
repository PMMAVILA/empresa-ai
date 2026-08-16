/**
 * Gráfico de área compacto, sin dependencias.
 *
 * Se dibuja con una curva de Catmull-Rom convertida a Bézier cúbica
 * para que la línea no se vea quebrada entre puntos. Es un componente
 * de servidor: no hay estado ni interacción, sólo el trazo.
 */
export default function Sparkline({
  values,
  height = 150,
  stroke = "url(#spark-line)",
  fill = "url(#spark-fill)",
  label,
}: {
  values: number[];
  height?: number;
  stroke?: string;
  fill?: string;
  /** Descripción para lectores de pantalla: un gráfico solo no es accesible. */
  label: string;
}) {
  const W = 600;
  const H = height;
  const pad = 10;

  if (values.length < 2) {
    return (
      <p className="py-8 text-center text-sm" style={{ color: "var(--ink-3)" }}>
        Todavía no hay suficientes datos para dibujar la tendencia.
      </p>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i): [number, number] => [
    (i / (values.length - 1)) * W,
    H - pad - ((v - min) / span) * (H - pad * 2),
  ]);

  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    d +=
      ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6}` +
      ` ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6}` +
      ` ${p2[0]},${p2[1]}`;
  }

  const [ex, ey] = pts[pts.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="relative z-10 block w-full"
      style={{ height, overflow: "visible" }}
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,176,32,.42)" />
          <stop offset="100%" stopColor="rgba(255,176,32,0)" />
        </linearGradient>
        <linearGradient id="spark-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--ghost-lit)" />
          <stop offset="45%" stopColor="var(--amber)" />
          <stop offset="100%" stopColor="var(--spark)" />
        </linearGradient>
      </defs>

      <g stroke="rgba(255,246,224,.055)" strokeWidth="1">
        <line x1="0" y1={H * 0.25} x2={W} y2={H * 0.25} />
        <line x1="0" y1={H * 0.5} x2={W} y2={H * 0.5} />
        <line x1="0" y1={H * 0.75} x2={W} y2={H * 0.75} />
      </g>

      <path d={`${d} L${W},${H} L0,${H} Z`} fill={fill} />
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        style={{ filter: "drop-shadow(0 0 7px rgba(255,176,32,.7))" }}
      />
      {/* El último punto marcado: es el dato que más importa. */}
      <circle
        cx={ex}
        cy={ey}
        r="4.5"
        fill="var(--nucleus)"
        stroke="var(--spark)"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
