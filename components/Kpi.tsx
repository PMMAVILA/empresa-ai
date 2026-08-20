/**
 * Cifra suelta con su etiqueta. Estaba escrita a mano dentro del
 * Núcleo; la sacamos afuera cuando Transacciones y Reportes empezaron
 * a mostrar las mismas cifras y cada pantalla las pintaba distinto.
 */
export default function Kpi({
  label,
  valor,
  hint,
  tono,
}: {
  label: string;
  valor: string;
  hint?: string;
  tono?: "profit" | "loss";
}) {
  return (
    <div className="relative z-10">
      <div className="label">{label}</div>
      <div
        className="kpi mt-1"
        style={{
          color:
            tono === "profit" ? "var(--profit)" : tono === "loss" ? "var(--spark)" : undefined,
        }}
      >
        {valor}
      </div>
      {hint && <p className="row-s mt-1">{hint}</p>}
    </div>
  );
}
