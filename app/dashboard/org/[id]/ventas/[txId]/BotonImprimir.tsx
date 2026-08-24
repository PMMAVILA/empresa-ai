"use client";

/**
 * Imprimir y descargar son el mismo botón.
 *
 * En el diálogo de impresión de cualquier navegador está "Guardar como
 * PDF", así que una sola acción cubre las dos cosas y no hay que
 * arrastrar una librería de PDF al servidor. Cuando el comprobante ya
 * pasó por SUNAT, el PDF oficial del proveedor está al lado — ese es
 * el que tiene el código QR y vale como representación impresa.
 */
export default function BotonImprimir() {
  return (
    <button type="button" className="btn-hud" onClick={() => window.print()}>
      Imprimir o guardar PDF
    </button>
  );
}
