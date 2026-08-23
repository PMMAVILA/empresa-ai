/**
 * Exportación de un reporte a Excel.
 *
 * Genera un .xlsx de verdad y no un CSV renombrado: los reportes
 * llevan montos y fechas, y en un CSV eso llega como texto que Excel
 * reinterpreta según la configuración regional de quien lo abre —
 * "1.234,50" se vuelve mil doscientos treinta y cuatro coma cinco o
 * uno coma dos según la máquina. Acá las celdas van tipadas: número es
 * número, fecha es fecha, y el formato lo pone la planilla.
 *
 * Comparte el catálogo con la pantalla (lib/reports/catalogo.ts), así
 * que las columnas del archivo son exactamente las de la tabla.
 */
import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { rangoDesdeParams } from "@/lib/reports/periods";
import {
  buscarReporte,
  argumentosDe,
  nombreDeArchivo,
  idDeBitacora,
  definicionDeBitacora,
  type TipoColumna,
  type DefinicionReporte,
} from "@/lib/reports/catalogo";
import { columnasDeBitacora, type Campo } from "@/lib/bitacoras/modelo";

/** Formato de celda de Excel por tipo de columna. */
const FORMATO: Partial<Record<TipoColumna, string>> = {
  dinero: '"S/" #,##0.00',
  numero: "#,##0.00",
  entero: "#,##0",
  porcentaje: '0.0"%"',
  dias: '0.0" d"',
  fecha: "dd/mm/yyyy",
  fechahora: "dd/mm/yyyy hh:mm",
};

const NUMERICOS: TipoColumna[] = ["dinero", "numero", "entero", "porcentaje", "dias"];

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const { id: orgId } = await props.params;
  const q = request.nextUrl.searchParams;

  const supabase = await createClient();

  // Una bitácora es un reporte más, sólo que sus columnas no se saben
  // hasta leer sus campos. Se arma la misma definición que las fijas y
  // el resto de la función no distingue.
  const bitacoraId = idDeBitacora(q.get("r"));
  let def: DefinicionReporte | null;

  if (bitacoraId) {
    const [{ data: bitacora }, { data: campos }] = await Promise.all([
      supabase
        .from("bitacoras")
        .select("id, name, description, usa_sujetos")
        .eq("id", bitacoraId)
        .eq("organization_id", orgId)
        .maybeSingle(),
      supabase
        .from("bitacora_campos")
        .select("clave, label, tipo, rol, unidad, orden, activo")
        .eq("bitacora_id", bitacoraId)
        .order("orden"),
    ]);

    def = bitacora
      ? definicionDeBitacora(
          bitacora,
          columnasDeBitacora((campos ?? []) as Campo[], bitacora.usa_sujetos)
        )
      : null;
  } else {
    def = buscarReporte(q.get("r"));
  }

  if (!def) {
    return NextResponse.json({ error: "Reporte desconocido" }, { status: 404 });
  }

  // La sesión se verifica igual que en cualquier pantalla. Después,
  // las RLS de las funciones hacen el resto: si esta persona no es
  // miembro de la organización, la consulta vuelve vacía — no hace
  // falta (ni alcanzaría) confiar en el orgId de la URL.
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) {
    return NextResponse.json({ error: "Sesión vencida" }, { status: 401 });
  }

  const rango = rangoDesdeParams(
    q.get("periodo") ?? undefined,
    q.get("desde") ?? undefined,
    q.get("hasta") ?? undefined,
    "quarterly"
  );
  const sede = q.get("sede") || null;

  const { data, error } = await supabase.rpc(
    def.rpc,
    bitacoraId
      ? {
          p_bitacora_id: bitacoraId,
          p_desde: rango.start,
          p_hasta: rango.end,
          p_sujeto_id: q.get("sujeto") || null,
        }
      : argumentosDe(def, { orgId, desde: rango.start, hasta: rango.end, sede })
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  // Los registros de una bitácora traen sus valores dentro de `datos`;
  // se aplanan para que cada campo sea una columna de la planilla.
  const filas = ((data ?? []) as Record<string, unknown>[]).map((f) =>
    bitacoraId && f.datos && typeof f.datos === "object"
      ? { ...f, ...(f.datos as Record<string, unknown>) }
      : f
  );

  const libro = new ExcelJS.Workbook();
  libro.creator = "Empresa AI";
  libro.created = new Date();

  const hoja = libro.addWorksheet(def.label.slice(0, 31));

  // Una banda de contexto arriba: abierto seis meses después, un
  // archivo de números sin decir de qué período es no sirve de nada.
  hoja.addRow([def.label]);
  hoja.getRow(1).font = { bold: true, size: 14 };
  hoja.addRow([
    def.usaPeriodo ? `Período: ${rango.start} a ${rango.end}` : `Al ${new Date().toISOString().slice(0, 10)}`,
  ]);
  hoja.addRow([sede ? "Sede filtrada" : "Todas las sedes"]);
  hoja.addRow([]);

  const filaCabecera = hoja.addRow(def.columnas.map((c) => c.label));
  filaCabecera.font = { bold: true };
  filaCabecera.eachCell((celda) => {
    celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3E6C8" } };
    celda.border = { bottom: { style: "thin" } };
  });

  for (const fila of filas) {
    hoja.addRow(
      def.columnas.map((c) => {
        const v = fila[c.clave];
        if (v === null || v === undefined) return null;
        if (NUMERICOS.includes(c.tipo)) return Number(v);
        if (c.tipo === "fecha" || c.tipo === "fechahora") return new Date(String(v));
        return String(v);
      })
    );
  }

  def.columnas.forEach((c, i) => {
    const columna = hoja.getColumn(i + 1);
    columna.width = c.ancho ?? 16;
    if (FORMATO[c.tipo]) columna.numFmt = FORMATO[c.tipo];
  });

  // Fijar la cabecera y dejar los filtros puestos: quien baja esto lo
  // primero que hace es filtrar por sede o por producto.
  hoja.views = [{ state: "frozen", ySplit: 5 }];
  hoja.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: 5 + filas.length, column: def.columnas.length },
  };

  const buffer = await libro.xlsx.writeBuffer();

  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nombreDeArchivo(def, {
        desde: rango.start,
        hasta: rango.end,
      })}"`,
      "Cache-Control": "no-store",
    },
  });
}
