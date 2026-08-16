"use client";

import { Icon } from "./Icon";

// Las 6 entidades con borrado (clientes, proveedores, productos,
// transacciones, documentos, fotos) necesitan exactamente el mismo
// comportamiento: confirmar antes de ejecutar una acción irreversible.
export function DeleteButton({
  action,
  confirmText,
  label = "Eliminar",
  compact = false,
}: {
  action: () => void;
  confirmText: string;
  label?: string;
  /** Versión chica, para usar dentro de una fila de lista. */
  compact?: boolean;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(confirmText)) e.preventDefault();
      }}
    >
      <button
        type="submit"
        className={compact ? "icon-btn" : "btn-hud"}
        style={{
          color: "var(--spark)",
          borderColor: "rgba(255,61,31,.35)",
          ...(compact ? { width: 36, height: 36, borderRadius: 9 } : null),
        }}
        aria-label={compact ? label : undefined}
        title={compact ? label : undefined}
      >
        <Icon name="x" size={compact ? 14 : 15} />
        {!compact && label}
      </button>
    </form>
  );
}
