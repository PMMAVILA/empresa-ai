import type { ReactNode } from "react";

type Opcion = { value: string; label: string };

/**
 * Campo de formulario con etiqueta visible.
 *
 * El proyecto venía usando sólo `placeholder` como etiqueta: desaparece
 * apenas se empieza a escribir, y los lectores de pantalla no siempre
 * lo anuncian. Acá la etiqueta es un `<label>` de verdad y el
 * placeholder queda para el ejemplo.
 */
export default function Field({
  label,
  name,
  type = "text",
  defaultValue,
  placeholder,
  required,
  hint,
  step,
  minLength,
  options,
  children,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number | null;
  placeholder?: string;
  required?: boolean;
  hint?: string;
  step?: string;
  minLength?: number;
  /** Si viene, el control es un <select> en vez de un <input>. */
  options?: Opcion[];
  /** Control propio (por ejemplo un textarea) en vez del generado. */
  children?: ReactNode;
}) {
  const id = `f-${name}`;
  const describedBy = hint ? `${id}-hint` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label className="label" htmlFor={id}>
        {label}
        {required && (
          <span aria-hidden="true" style={{ color: "var(--spark)" }}>
            {" "}
            *
          </span>
        )}
      </label>

      {children ??
        (options ? (
          <select
            id={id}
            name={name}
            required={required}
            defaultValue={defaultValue ?? ""}
            aria-describedby={describedBy}
            className="min-h-[44px] w-full text-sm"
          >
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            name={name}
            type={type}
            step={step}
            minLength={minLength}
            required={required}
            placeholder={placeholder}
            defaultValue={defaultValue ?? undefined}
            aria-describedby={describedBy}
            className="min-h-[44px] w-full text-sm"
          />
        ))}

      {hint && (
        <p id={describedBy} className="row-s">
          {hint}
        </p>
      )}
    </div>
  );
}
