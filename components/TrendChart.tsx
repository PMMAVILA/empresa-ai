// Paso 17 (Dashboard): gráfico de barras ingresos vs egresos por mes,
// SVG inline (sin librería — el volumen de datos es chico y esto
// evita sumar una dependencia nueva). Criterio de ui-ux-pro-max
// (chart-type "Trend Over Time" → line/bar) + accesibilidad
// (screen-reader-summary, tooltip-keyboard): cada barra lleva un
// <title> con el valor exacto, no depende solo del alto visual.
// Las barras animan con scaleY (transform, no height — compositor-
// friendly, criterio emil-design-eng) desde su propia base
// (transformBox: fill-box, no el viewport del SVG).
//
// Presentación alineada al sistema visual del Núcleo: cuadrícula de
// referencia con cifras de escala, mes en curso destacado, degradados
// con halo y etiquetas en la mono del proyecto.
import { money, MONEDA_POR_DEFECTO } from "@/lib/money";

type Mes = { label: string; income: number; expense: number };

// Geometría en unidades del viewBox.
const EJE = 32; // carril propio para las cifras de escala
const PASO = 46;
const BARRA = 13;
const TOPE = 20; // techo del área de datos
const PISO = 120;
const ALTO_UTIL = PISO - TOPE;

/** Redondea el techo de la escala a un número "redondo" legible. */
function techoEscala(max: number) {
  if (max <= 0) return 1;
  const orden = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / orden) * orden;
}

function abreviar(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 ? 1 : 0)}k`;
  return String(Math.round(n));
}

export function TrendChart({
  data,
  currency = MONEDA_POR_DEFECTO,
}: {
  data: Mes[];
  currency?: string;
}) {
  // Un gráfico que no puede decir nada no debería dibujarse. Hacen
  // falta al menos 3 meses con movimiento: con 2 no hay tendencia que
  // leer, sólo barras sueltas, huecos y una leyenda que promete series
  // vacías.
  const conMovimiento = data.filter((d) => d.income > 0 || d.expense > 0);
  if (conMovimiento.length < 3) {
    return (
      <div className="relative z-10">
        <p className="text-sm" style={{ color: "var(--ink-2)" }}>
          Todavía no hay suficiente historia para una tendencia: sólo{" "}
          <b style={{ color: "var(--nucleus)" }}>
            {conMovimiento.length} de los últimos {data.length} meses
          </b>{" "}
          {conMovimiento.length === 1 ? "tiene" : "tienen"} movimiento.
        </p>
        {conMovimiento.length > 0 && (
          <p className="row-s mt-3">
            {conMovimiento.map((d, i) => (
              <span key={d.label}>
                {i > 0 && " · "}
                {d.label.toUpperCase()}{" "}
                <span style={{ color: d.income >= d.expense ? "var(--profit)" : "var(--spark)" }}>
                  {money(d.income - d.expense, currency)}
                </span>
              </span>
            ))}
          </p>
        )}
      </div>
    );
  }

  const max = Math.max(...data.flatMap((d) => [d.income, d.expense]));
  const techo = techoEscala(max);
  const alto = (v: number) => Math.max((v / techo) * ALTO_UTIL, 1);
  const ancho = EJE + data.length * PASO;
  const ultimo = data.length - 1;

  // Líneas de referencia: sin escala, una barra "alta" no significa
  // nada. En mitades y no en tercios — con un techo redondo (200k) los
  // tercios daban cifras como "133.3k", que no ayudan a estimar.
  const marcas = [1, 0.5].map((f) => ({
    v: techo * f,
    y: PISO - ALTO_UTIL * f,
  }));

  return (
    <div className="relative z-10 w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${ancho} 142`}
        className="w-full"
        style={{ minWidth: `${ancho}px` }}
        role="img"
        aria-label={`Ingresos y egresos de los últimos ${data.length} meses. ${data
          .map(
            (d) =>
              `${d.label}: ingresos ${money(d.income, currency)}, egresos ${money(
                d.expense,
                currency
              )}`
          )
          .join(". ")}.`}
      >
        <defs>
          <linearGradient id="tc-in" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22C55E" />
            <stop offset="100%" stopColor="#15803D" />
          </linearGradient>
          <linearGradient id="tc-out" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF7A1A" />
            <stop offset="100%" stopColor="#FF3D1F" />
          </linearGradient>
        </defs>

        {marcas.map((m) => (
          <g key={m.y}>
            <line
              x1={EJE}
              y1={m.y}
              x2={ancho}
              y2={m.y}
              stroke="rgba(255,246,224,.055)"
            />
            <text
              x={EJE - 4}
              y={m.y + 3}
              textAnchor="end"
              fontSize="8"
              fill="currentColor"
              opacity={0.38}
              fontFamily="var(--font-mono)"
            >
              {abreviar(m.v)}
            </text>
          </g>
        ))}
        <line x1={EJE} y1={PISO} x2={ancho} y2={PISO} stroke="rgba(255,176,32,.3)" />

        {/* El mes en curso es el dato que más se mira: va marcado. */}
        <rect
          x={EJE + ultimo * PASO - 6}
          y={TOPE - 6}
          width={PASO - 4}
          height={ALTO_UTIL + 6}
          rx="4"
          fill="rgba(255,176,32,.05)"
        />

        {data.map((d, i) => {
          const x = EJE + i * PASO;
          const hi = alto(d.income);
          const he = alto(d.expense);
          const actual = i === ultimo;
          const halo = actual ? 7 : 5;
          const op = actual ? 0.7 : 0.45;
          return (
            <g key={d.label}>
              <rect
                x={x}
                y={PISO - hi}
                width={BARRA}
                height={hi}
                rx={3}
                fill="url(#tc-in)"
                className="origin-bottom animate-grow-y"
                style={{
                  animationDelay: `${i * 25}ms`,
                  transformBox: "fill-box",
                  filter: `drop-shadow(0 0 ${halo}px rgba(34,197,94,${op}))`,
                }}
              >
                <title>{`${d.label} — Ingresos: ${money(d.income, currency)}`}</title>
              </rect>
              <rect
                x={x + BARRA + 3}
                y={PISO - he}
                width={BARRA}
                height={he}
                rx={3}
                fill="url(#tc-out)"
                className="origin-bottom animate-grow-y"
                style={{
                  animationDelay: `${i * 25 + 15}ms`,
                  transformBox: "fill-box",
                  filter: `drop-shadow(0 0 ${halo}px rgba(255,61,31,${op}))`,
                }}
              >
                <title>{`${d.label} — Egresos: ${money(d.expense, currency)}`}</title>
              </rect>
              <text
                x={x + BARRA + 1}
                y={PISO + 16}
                textAnchor="middle"
                fontSize="8.5"
                letterSpacing="1.2"
                fontFamily="var(--font-mono)"
                fill={actual ? "var(--amber)" : "currentColor"}
                opacity={actual ? 1 : 0.55}
              >
                {d.label.toUpperCase()}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-3 flex gap-4">
        {[
          ["Ingresos", "linear-gradient(180deg,#22C55E,#15803D)"],
          ["Egresos", "linear-gradient(180deg,#FF7A1A,#FF3D1F)"],
        ].map(([texto, fondo]) => (
          <span key={texto} className="label flex items-center gap-1.5">
            <i
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ background: fondo }}
            />
            {texto}
          </span>
        ))}
      </div>
    </div>
  );
}
