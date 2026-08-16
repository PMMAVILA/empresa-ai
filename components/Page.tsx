import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** Encabezado de sección: el mismo titular degradado del Núcleo. */
export function PageHead({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-5">
      <h1 className="stage-title">{title}</h1>
      {description && (
        <p className="mt-1.5 text-sm" style={{ color: "var(--ink-2)" }}>
          {description}
        </p>
      )}
    </div>
  );
}

/**
 * Error de una server action. Va en un `role="alert"` para que los
 * lectores de pantalla lo anuncien al volver del redirect.
 */
export function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
      style={{
        color: "var(--spark)",
        borderColor: "rgba(255,61,31,.4)",
        background: "rgba(255,61,31,.08)",
      }}
    >
      <Icon name="alert" size={16} className="mt-0.5 flex-none" />
      {message}
    </p>
  );
}

/** Tarjeta con el mismo cromo que los widgets, fuera del tablero. */
export function Panel({
  title,
  icon,
  action,
  children,
  className = "",
}: {
  title: string;
  icon: IconName;
  /** Contenido opcional a la derecha del título (un contador, un link). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`w ${className}`}>
      <header className="w-head">
        <span className="w-icon">
          <Icon name={icon} size={14} />
        </span>
        <span className="label flex-1 truncate">{title}</span>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Mensaje de lista vacía: siempre explica qué hacer, no sólo que no hay nada. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="relative z-10 py-3 text-sm" style={{ color: "var(--ink-3)" }}>
      {children}
    </p>
  );
}
