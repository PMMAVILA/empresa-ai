// Traduce el error de violación de foreign key (código Postgres
// "23503") a un mensaje humano — sin esto, borrar un cliente que ya
// tiene transacciones (por ejemplo) muestra el mensaje crudo de la
// base en vez de algo que un usuario no técnico pueda entender.
export function friendlyDeleteError(
  error: { code?: string; message: string },
  hint: string
): string {
  return error.code === "23503" ? `No se puede eliminar: ${hint}.` : error.message;
}
