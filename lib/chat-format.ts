// Movido acá desde lib/whatsapp.ts al reemplazar el canal por
// Telegram (WhatsApp bloqueado por Meta, Baileys descartado por
// riesgo de baneo — ver README) — es genérico, no específico de
// ningún canal: aplanar una tabla a texto plano sirve igual para
// Telegram que para WhatsApp.
export function tableToText(table: { columns: string[]; rows: Record<string, unknown>[] }): string {
  return table.rows
    .map((row) =>
      table.columns
        .map((col) => `${col}: ${row[col] === null || row[col] === undefined ? "-" : String(row[col])}`)
        .join(" · ")
    )
    .join("\n");
}
