/**
 * El "spot de storytelling" de los reportes: resumen en castellano y
 * consejos, sacados de los mismos números que muestran las tablas.
 *
 * Es determinístico y no llama al modelo a propósito. La narrativa con
 * LLM ya existe (lib/reports/narrative.ts) y sigue estando para el
 * reporte guardado; esto es lo que se ve *siempre* al abrir la
 * pantalla, y una pantalla que tarda dos segundos y cuesta plata cada
 * vez que alguien cambia el filtro no la usa nadie.
 *
 * Función pura: entra la data agregada, sale texto. Se prueba entera
 * sin credenciales.
 */

export interface ResumenPeriodo {
  ingresos: number;
  egresos: number;
  utilidad: number;
  ventas: number;
  ticket_promedio: number;
  descuentos: number;
}

export interface DiaSerie {
  dia: string;
  ingresos: number;
  ventas: number;
}

export interface DatosHistoria {
  actual: ResumenPeriodo;
  anterior?: ResumenPeriodo | null;
  porDia: DiaSerie[];
  porSede?: { sede: string; ingresos: number; utilidad: number }[];
  porCampana?: { campana: string; descuento: number; ingreso_atribuido: number }[];
  porProducto?: { producto: string; ingresos: number; unidades: number }[];
}

export interface Historia {
  titular: string;
  parrafos: string[];
  consejos: string[];
}

const DIAS_NOMBRE = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

const soles = (n: number) =>
  new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    maximumFractionDigits: 0,
  }).format(n);

const pct = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;

/** Día ISO (1 = lunes … 7 = domingo) sin que la zona horaria corra la
 *  fecha un día para atrás (ver el mismo problema en campaigns/engine). */
function diaSemana(fecha: string): number {
  const [a, m, d] = fecha.split("-").map(Number);
  const dia = new Date(a, m - 1, d).getDay();
  return dia === 0 ? 7 : dia;
}

/**
 * Proyección de ingresos por regresión lineal sobre la serie diaria.
 *
 * Devuelve null con menos de 90 días cargados. No es prudencia
 * decorativa: una recta sobre tres semanas de datos extrapola el
 * ruido, y un número inventado con pinta de pronóstico es peor que no
 * mostrar nada — alguien compra stock con eso.
 */
export function proyeccion(
  porDia: DiaSerie[],
  diasAdelante = 30
): { total: number; porDia: number; confianza: "baja" | "media" } | null {
  const puntos = porDia.filter((d) => Number.isFinite(d.ingresos));
  if (puntos.length < 90) return null;

  const n = puntos.length;
  const sumX = (n * (n - 1)) / 2;
  const sumY = puntos.reduce((a, p) => a + p.ingresos, 0);
  const sumXY = puntos.reduce((a, p, i) => a + i * p.ingresos, 0);
  const sumXX = puntos.reduce((a, _, i) => a + i * i, 0);

  const denominador = n * sumXX - sumX * sumX;
  if (denominador === 0) return null;

  const pendiente = (n * sumXY - sumX * sumY) / denominador;
  const intercepto = (sumY - pendiente * sumX) / n;

  let total = 0;
  for (let i = n; i < n + diasAdelante; i++) {
    total += Math.max(0, intercepto + pendiente * i);
  }

  return {
    total: Math.round(total),
    porDia: Math.round(total / diasAdelante),
    // Nunca "alta": son ventas de mostrador, no una serie estacional
    // modelada. Con un trimestre alcanza para una tendencia, no para
    // un pronóstico.
    confianza: n >= 180 ? "media" : "baja",
  };
}

const variacion = (hoy: number, antes: number): number | null =>
  antes === 0 ? null : (hoy - antes) / antes;

export function contarLaHistoria(d: DatosHistoria): Historia {
  const { actual, anterior } = d;
  const parrafos: string[] = [];
  const consejos: string[] = [];

  const margen = actual.ingresos === 0 ? 0 : actual.utilidad / actual.ingresos;
  const creciIngresos = anterior ? variacion(actual.ingresos, anterior.ingresos) : null;

  // ── Titular ──────────────────────────────────────────────────
  let titular: string;
  if (actual.ventas === 0) {
    titular = "Sin ventas en este período";
  } else if (creciIngresos === null) {
    titular = `${soles(actual.ingresos)} en ${actual.ventas} ventas`;
  } else if (creciIngresos > 0.05) {
    titular = `Las ventas crecieron ${pct(creciIngresos)} respecto del período anterior`;
  } else if (creciIngresos < -0.05) {
    titular = `Las ventas cayeron ${pct(creciIngresos)} respecto del período anterior`;
  } else {
    titular = "Las ventas se mantuvieron estables";
  }

  if (actual.ventas === 0) {
    return {
      titular,
      parrafos: ["No hay movimientos cargados en el rango elegido, así que no hay nada que contar todavía."],
      consejos: ["Probá ampliar el período o revisá que las ventas se estén cargando con la fecha correcta."],
    };
  }

  // ── Párrafo 1: la plata ──────────────────────────────────────
  parrafos.push(
    `Entraron ${soles(actual.ingresos)} y salieron ${soles(actual.egresos)}, ` +
      `así que quedaron ${soles(actual.utilidad)} de utilidad — un margen del ${(margen * 100).toFixed(1)}%. ` +
      `Fueron ${actual.ventas} ventas, con un ticket promedio de ${soles(actual.ticket_promedio)}.`
  );

  if (margen < 0) {
    consejos.push(
      "El período cerró en pérdida: los egresos superaron a los ingresos. Antes de mirar promociones, revisá qué gasto se llevó la diferencia."
    );
  } else if (margen < 0.15) {
    consejos.push(
      `El margen del ${(margen * 100).toFixed(1)}% es ajustado. Un aumento chico de precio en los productos que más rotan mueve más la aguja que vender más unidades.`
    );
  }

  // ── Párrafo 2: el ritmo de la semana ─────────────────────────
  if (d.porDia.length >= 7) {
    const porDiaSemana = new Map<number, { total: number; dias: number }>();
    for (const p of d.porDia) {
      const k = diaSemana(p.dia);
      const acc = porDiaSemana.get(k) ?? { total: 0, dias: 0 };
      acc.total += p.ingresos;
      acc.dias += 1;
      porDiaSemana.set(k, acc);
    }

    const promedios = [...porDiaSemana.entries()]
      .map(([k, v]) => ({ k, promedio: v.total / v.dias }))
      .sort((a, b) => b.promedio - a.promedio);

    if (promedios.length >= 3 && promedios[0].promedio > 0) {
      const mejor = promedios[0];
      const peor = promedios[promedios.length - 1];
      parrafos.push(
        `El mejor día de la semana es el ${DIAS_NOMBRE[mejor.k - 1]} (${soles(mejor.promedio)} promedio) ` +
          `y el más flojo el ${DIAS_NOMBRE[peor.k - 1]} (${soles(peor.promedio)}).`
      );
      if (peor.promedio < mejor.promedio * 0.5) {
        consejos.push(
          `El ${DIAS_NOMBRE[peor.k - 1]} rinde menos de la mitad que el ${DIAS_NOMBRE[mejor.k - 1]}. ` +
            `Es el día donde una campaña acotada a ese día tiene más para ganar y menos para resignar.`
        );
      }
    }
  }

  // ── Párrafo 3: las campañas ──────────────────────────────────
  const campanas = (d.porCampana ?? []).filter((c) => c.descuento > 0);
  if (campanas.length > 0) {
    const totalDescuento = campanas.reduce((a, c) => a + c.descuento, 0);
    const conRetorno = [...campanas].sort(
      (a, b) => b.ingreso_atribuido / b.descuento - a.ingreso_atribuido / a.descuento
    );
    const mejor = conRetorno[0];
    const peor = conRetorno[conRetorno.length - 1];

    parrafos.push(
      `Las campañas resignaron ${soles(totalDescuento)} y movieron ${soles(
        campanas.reduce((a, c) => a + c.ingreso_atribuido, 0)
      )} en las líneas que alcanzaron. ` +
        `La más eficiente es "${mejor.campana}": ${(mejor.ingreso_atribuido / mejor.descuento).toFixed(1)} soles vendidos por cada sol resignado.`
    );

    if (conRetorno.length > 1 && peor.ingreso_atribuido / peor.descuento < 3) {
      consejos.push(
        `"${peor.campana}" devuelve ${(peor.ingreso_atribuido / peor.descuento).toFixed(1)} soles por cada sol de descuento, bastante menos que el resto. Vale revisar si hace falta que siga activa.`
      );
    }

    const pesoDescuento = actual.ingresos === 0 ? 0 : totalDescuento / actual.ingresos;
    if (pesoDescuento > 0.15) {
      consejos.push(
        `Los descuentos son el ${(pesoDescuento * 100).toFixed(0)}% de lo facturado. Por encima del 15% dejan de ser promoción y pasan a ser el precio real — conviene bajar la lista y sacar la campaña.`
      );
    }
  } else if (actual.descuentos === 0) {
    consejos.push(
      "No hubo ningún descuento en el período. Una campaña acotada al día más flojo es la forma más barata de probar si hay demanda escondida."
    );
  }

  // ── Párrafo 4: concentración de producto ─────────────────────
  const productos = d.porProducto ?? [];
  if (productos.length > 0 && actual.ingresos > 0) {
    const top = productos[0];
    const peso = top.ingresos / actual.ingresos;
    parrafos.push(
      `Lo que más factura es "${top.producto}": ${soles(top.ingresos)} en ${top.unidades} unidades, ` +
        `el ${(peso * 100).toFixed(0)}% de la facturación.`
    );
    if (peso > 0.4) {
      consejos.push(
        `Un solo producto explica el ${(peso * 100).toFixed(0)}% de lo que entra. Si se corta el stock de "${top.producto}" se corta casi la mitad del negocio: es el primero que no puede faltar.`
      );
    }
  }

  // ── Párrafo 5: sedes ─────────────────────────────────────────
  const sedes = (d.porSede ?? []).filter((s) => s.ingresos > 0);
  if (sedes.length > 1) {
    const orden = [...sedes].sort((a, b) => b.ingresos - a.ingresos);
    const arriba = orden[0];
    const abajo = orden[orden.length - 1];
    parrafos.push(
      `Entre sedes, ${arriba.sede} factura ${soles(arriba.ingresos)} y ${abajo.sede} ${soles(abajo.ingresos)}.`
    );
    if (abajo.ingresos < arriba.ingresos * 0.6) {
      consejos.push(
        `${abajo.sede} factura bastante menos que ${arriba.sede}. Antes de asumir que es la zona, compará el ticket promedio: si es parecido, el problema es cuánta gente entra, no cuánto compra.`
      );
    }
  }

  const proy = proyeccion(d.porDia);
  if (proy) {
    parrafos.push(
      `Siguiendo la tendencia de estos ${d.porDia.length} días, los próximos 30 cerrarían cerca de ${soles(
        proy.total
      )} (${soles(proy.porDia)} por día). Es una recta sobre lo que ya pasó, no un pronóstico: sirve para ordenar compras, no para comprometerse.`
    );
  }

  if (consejos.length === 0) {
    consejos.push("El período no muestra nada fuera de lugar: el margen, los descuentos y la concentración están en rangos razonables.");
  }

  return { titular, parrafos, consejos };
}
