"use client";

// Primer componente compartido del proyecto — las 6 entidades con
// borrado (clientes, proveedores, productos, transacciones,
// documentos, fotos) necesitan exactamente el mismo comportamiento:
// confirmar antes de ejecutar una acción irreversible.
export function DeleteButton({
  action,
  confirmText,
  label = "Eliminar",
}: {
  action: () => void;
  confirmText: string;
  label?: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(confirmText)) e.preventDefault();
      }}
    >
      <button type="submit" className="text-red-600 text-xs underline">
        {label}
      </button>
    </form>
  );
}
