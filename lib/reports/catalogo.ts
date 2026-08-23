/**
 * Catálogo de reportes.
 *
 * Un solo lugar declara qué reportes existen, de qué función de la
 * base sale cada uno y cómo se llaman y formatean sus columnas. La
 * pantalla y el exportador a Excel leen de acá, así que la tabla que
 * se ve y el archivo que se baja no pueden divergir — que es lo que
 * pasa siempre cuando el exportador arma sus propias cabeceras.
 *
 * Agregar un reporte nuevo es agregar una entrada acá y la función SQL
 * que la alimenta. No hay que tocar ni la pantalla ni la exportación.
 */

export type TipoColumna =
  | "texto"
  | "numero"
  | "dinero"
  | "entero"
  | "fecha"
  | "fechahora"
  | "porcentaje"
  | "dias";

export interface Columna {
  clave: string;
  label: string;
  tipo: TipoColumna;
  /** Ancho sugerido en la planilla, en caracteres. */
  ancho?: number;
}

export interface DefinicionReporte {
  slug: string;
  label: string;
  descripcion: string;
  /** Función de Postgres que lo alimenta. */
  rpc: string;
  /** Si toma `p_desde`/`p_hasta`. Inventario no: es la foto de hoy. */
  usaPeriodo: boolean;
  /** Si toma `p_location_id`. Por sede no: la gracia es comparar. */
  usaSede: boolean;
  columnas: Columna[];
}

export const REPORTES: DefinicionReporte[] = [
  {
    slug: "detalle",
    label: "Detalle de ventas y compras",
    descripcion:
      "Una fila por línea de cada movimiento: qué se vendió, quién lo registró, con qué campaña y con qué código. Es el reporte para bajar y cruzar en una planilla.",
    rpc: "reporte_detalle",
    usaPeriodo: true,
    usaSede: true,
    columnas: [
      { clave: "fecha", label: "Fecha", tipo: "fecha", ancho: 12 },
      { clave: "tipo", label: "Tipo", tipo: "texto", ancho: 10 },
      { clave: "sede", label: "Sede", tipo: "texto", ancho: 18 },
      { clave: "contraparte", label: "Cliente / Proveedor", tipo: "texto", ancho: 24 },
      { clave: "vendedor", label: "Registrado por", tipo: "texto", ancho: 24 },
      { clave: "producto", label: "Producto", tipo: "texto", ancho: 32 },
      { clave: "cantidad", label: "Cantidad", tipo: "numero", ancho: 10 },
      { clave: "precio_unitario", label: "Precio unitario", tipo: "dinero", ancho: 14 },
      { clave: "descuento", label: "Descuento", tipo: "dinero", ancho: 12 },
      { clave: "campana", label: "Campaña", tipo: "texto", ancho: 22 },
      { clave: "codigo", label: "Código", tipo: "texto", ancho: 16 },
      { clave: "subtotal", label: "Subtotal", tipo: "dinero", ancho: 12 },
      { clave: "igv", label: "IGV", tipo: "dinero", ancho: 12 },
      { clave: "total_linea", label: "Total línea", tipo: "dinero", ancho: 13 },
      { clave: "forma_de_pago", label: "Forma de pago", tipo: "texto", ancho: 14 },
      { clave: "comprobante", label: "Comprobante", tipo: "texto", ancho: 13 },
    ],
  },
  {
    slug: "producto",
    label: "Rendimiento por producto",
    descripcion:
      "Top de productos por facturación, con en cuántas ventas distintas apareció cada uno y qué margen dejó. El margen usa el costo de hoy: sirve para ordenar productos entre sí, no para cerrar la contabilidad.",
    rpc: "reporte_producto_rendimiento",
    usaPeriodo: true,
    usaSede: true,
    columnas: [
      { clave: "producto", label: "Producto", tipo: "texto", ancho: 32 },
      { clave: "sku", label: "SKU", tipo: "texto", ancho: 14 },
      { clave: "ventas", label: "Ventas", tipo: "entero", ancho: 10 },
      { clave: "unidades", label: "Unidades", tipo: "numero", ancho: 11 },
      { clave: "ingresos", label: "Ingresos", tipo: "dinero", ancho: 14 },
      { clave: "descuento", label: "Descuento", tipo: "dinero", ancho: 13 },
      { clave: "costo_estimado", label: "Costo estimado", tipo: "dinero", ancho: 14 },
      { clave: "margen_estimado", label: "Margen estimado", tipo: "dinero", ancho: 15 },
      { clave: "margen_pct", label: "Margen %", tipo: "porcentaje", ancho: 11 },
      { clave: "precio_promedio", label: "Precio promedio", tipo: "dinero", ancho: 15 },
    ],
  },
  {
    slug: "inventario",
    label: "Inventario por producto",
    descripcion:
      "El estado de hoy más el movimiento del último mes. Ordenado por urgencia, no alfabéticamente: primero lo que está sin stock o bajo el mínimo.",
    rpc: "reporte_inventario",
    usaPeriodo: false,
    usaSede: true,
    columnas: [
      { clave: "producto", label: "Producto", tipo: "texto", ancho: 32 },
      { clave: "sku", label: "SKU", tipo: "texto", ancho: 14 },
      { clave: "sede", label: "Sede", tipo: "texto", ancho: 18 },
      { clave: "stock", label: "Stock", tipo: "numero", ancho: 10 },
      { clave: "minimo", label: "Mínimo", tipo: "numero", ancho: 10 },
      { clave: "estado", label: "Estado", tipo: "texto", ancho: 14 },
      { clave: "costo_unitario", label: "Costo unitario", tipo: "dinero", ancho: 14 },
      { clave: "valor_a_costo", label: "Valor a costo", tipo: "dinero", ancho: 14 },
      { clave: "entradas_mes", label: "Entradas (30 días)", tipo: "numero", ancho: 17 },
      { clave: "reposiciones_mes", label: "Veces repuesto", tipo: "entero", ancho: 15 },
      { clave: "salidas_mes", label: "Salidas (30 días)", tipo: "numero", ancho: 16 },
      { clave: "ultimo_abastecedor", label: "Último abastecedor", tipo: "texto", ancho: 24 },
      { clave: "ultima_entrada", label: "Última entrada", tipo: "fechahora", ancho: 18 },
    ],
  },
  {
    slug: "campana",
    label: "Rendimiento por campaña",
    descripcion:
      "Qué se resignó en descuentos contra qué se movió con eso. El ingreso atribuido es el de las líneas que llevaron la promoción, no el de la venta entera.",
    rpc: "reporte_por_campana",
    usaPeriodo: true,
    usaSede: true,
    columnas: [
      { clave: "campana", label: "Campaña", tipo: "texto", ancho: 28 },
      { clave: "usos", label: "Ventas", tipo: "entero", ancho: 10 },
      { clave: "unidades", label: "Unidades", tipo: "numero", ancho: 11 },
      { clave: "descuento", label: "Descuento resignado", tipo: "dinero", ancho: 19 },
      { clave: "ingreso_atribuido", label: "Ingreso atribuido", tipo: "dinero", ancho: 18 },
    ],
  },
  {
    slug: "sede",
    label: "Comparativo por sede",
    descripcion: "Ingresos, egresos y utilidad de cada local en el período.",
    rpc: "reporte_por_sede",
    usaPeriodo: true,
    usaSede: false,
    columnas: [
      { clave: "sede", label: "Sede", tipo: "texto", ancho: 22 },
      { clave: "ventas", label: "Ventas", tipo: "entero", ancho: 10 },
      { clave: "ingresos", label: "Ingresos", tipo: "dinero", ancho: 14 },
      { clave: "egresos", label: "Egresos", tipo: "dinero", ancho: 14 },
      { clave: "utilidad", label: "Utilidad", tipo: "dinero", ancho: 14 },
    ],
  },
  {
    slug: "vendedor",
    label: "Rendimiento por vendedor",
    descripcion: "Cuánto vendió cada persona y con qué ticket promedio.",
    rpc: "reporte_por_vendedor",
    usaPeriodo: true,
    usaSede: true,
    columnas: [
      { clave: "vendedor", label: "Vendedor", tipo: "texto", ancho: 26 },
      { clave: "ventas", label: "Ventas", tipo: "entero", ancho: 10 },
      { clave: "ingresos", label: "Ingresos", tipo: "dinero", ancho: 14 },
      { clave: "ticket_promedio", label: "Ticket promedio", tipo: "dinero", ancho: 16 },
    ],
  },
  {
    slug: "dia",
    label: "Movimiento por día",
    descripcion:
      "La serie diaria, con los días sin movimiento en cero — si faltaran, la curva uniría el viernes con el lunes como si el fin de semana no hubiera existido.",
    rpc: "reporte_por_dia",
    usaPeriodo: true,
    usaSede: true,
    columnas: [
      { clave: "dia", label: "Día", tipo: "fecha", ancho: 12 },
      { clave: "ventas", label: "Ventas", tipo: "entero", ancho: 10 },
      { clave: "ingresos", label: "Ingresos", tipo: "dinero", ancho: 14 },
      { clave: "egresos", label: "Egresos", tipo: "dinero", ancho: 14 },
      { clave: "utilidad", label: "Utilidad", tipo: "dinero", ancho: 14 },
    ],
  },
  {
    slug: "tareas",
    label: "Dilación de tareas",
    descripcion:
      "Mide demora, no volumen: cuánto tarda cada persona en arrancar algo que le asignaron y cuánto en terminarlo. Son dos problemas distintos y conviene no mezclarlos.",
    rpc: "reporte_dilacion_tareas",
    usaPeriodo: true,
    usaSede: false,
    columnas: [
      { clave: "responsable", label: "Responsable", tipo: "texto", ancho: 26 },
      { clave: "asignadas", label: "Asignadas", tipo: "entero", ancho: 11 },
      { clave: "terminadas", label: "Terminadas", tipo: "entero", ancho: 12 },
      { clave: "en_curso", label: "En curso", tipo: "entero", ancho: 10 },
      { clave: "pendientes", label: "Pendientes", tipo: "entero", ancho: 12 },
      { clave: "vencidas_abiertas", label: "Vencidas sin cerrar", tipo: "entero", ancho: 19 },
      { clave: "dias_en_arrancar", label: "Días en arrancar", tipo: "dias", ancho: 16 },
      { clave: "dias_en_terminar", label: "Días en terminar", tipo: "dias", ancho: 16 },
      { clave: "terminadas_a_tiempo", label: "A tiempo", tipo: "entero", ancho: 11 },
      { clave: "terminadas_tarde", label: "Tarde", tipo: "entero", ancho: 10 },
    ],
  },
];

export function buscarReporte(slug?: string | null): DefinicionReporte | null {
  if (!slug) return null;
  return REPORTES.find((r) => r.slug === slug) ?? null;
}

/** Argumentos para la RPC, según lo que ese reporte acepte. Pasarle
 *  `p_desde` a una función que no lo declara es un error de Postgres,
 *  no un parámetro ignorado. */
export function argumentosDe(
  def: DefinicionReporte,
  ctx: { orgId: string; desde: string; hasta: string; sede: string | null }
): Record<string, unknown> {
  const args: Record<string, unknown> = { org_id: ctx.orgId };
  if (def.usaPeriodo) {
    args.p_desde = ctx.desde;
    args.p_hasta = ctx.hasta;
  }
  if (def.usaSede) args.p_location_id = ctx.sede;
  return args;
}

/** Nombre del archivo que se baja. Con el rango adentro, porque en la
 *  carpeta de descargas tres archivos llamados "detalle.xlsx" no se
 *  distinguen. */
export function nombreDeArchivo(
  def: DefinicionReporte,
  ctx: { desde: string; hasta: string }
): string {
  const base = def.slug;
  return def.usaPeriodo
    ? `${base}_${ctx.desde}_a_${ctx.hasta}.xlsx`
    : `${base}_${new Date().toISOString().slice(0, 10)}.xlsx`;
}

/* ══ Bitácoras ═══════════════════════════════════════════════════
 *
 * Las bitácoras las define el cliente, así que sus reportes no pueden
 * estar en el array de arriba: se arman en tiempo de ejecución con sus
 * campos. Se representan con el slug `bitacora:<uuid>` para que entren
 * por el mismo camino que los demás — la pantalla y el exportador no
 * necesitan saber que existen dos clases de reporte.
 */

export const PREFIJO_BITACORA = "bitacora:";

export function idDeBitacora(slug?: string | null): string | null {
  if (!slug || !slug.startsWith(PREFIJO_BITACORA)) return null;
  const id = slug.slice(PREFIJO_BITACORA.length);
  // Se valida acá y no río abajo: este valor llega de la URL y termina
  // como argumento de una función de la base.
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Arma la definición de reporte de una bitácora a partir de sus
 *  campos. Devuelve la misma forma que las entradas fijas, así que la
 *  tabla, el Excel y el nombre del archivo salen del mismo código. */
export function definicionDeBitacora(
  bitacora: { id: string; name: string; description?: string | null; usa_sujetos: boolean },
  columnas: Columna[]
): DefinicionReporte {
  return {
    slug: `${PREFIJO_BITACORA}${bitacora.id}`,
    label: bitacora.name,
    descripcion:
      bitacora.description ??
      "Registros cargados en esta bitácora, con todos sus campos.",
    rpc: "bitacora_registros_tabla",
    usaPeriodo: true,
    usaSede: false,
    columnas,
  };
}
