// Paso 17 (Dashboard, sección 11 de la especificación). Server
// component — sin JS de cliente, el stagger de entrada se logra con
// animation-delay inline por índice (criterio emil-design-eng: stagger
// corto, 30-80ms entre elementos). Respeta prefers-reduced-motion
// automáticamente vía la regla global de app/globals.css.
export function DashboardKpiCard({
  label,
  value,
  index = 0,
  tone = "default",
  hint,
}: {
  label: string;
  value: string;
  index?: number;
  tone?: "default" | "profit" | "loss";
  hint?: string;
}) {
  const toneClass =
    tone === "profit"
      ? "text-core-profit"
      : tone === "loss"
      ? "text-core-spark"
      : "text-core-nucleus";

  return (
    <div
      className="border rounded-lg p-4 flex flex-col gap-1 animate-fade-in-up"
      style={{ animationDelay: `${index * 35}ms` }}
    >
      <span className="text-xs text-gray-500">{label}</span>
      <span className={`text-2xl font-semibold tabular-nums ${toneClass}`}>{value}</span>
      {hint && <span className="text-[11px] text-gray-500">{hint}</span>}
    </div>
  );
}
