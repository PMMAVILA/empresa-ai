/**
 * El modelo de las bitácoras, sin base de datos.
 *
 * Acá vive lo que hay que hacer bien: convertir lo que alguien escribe
 * en un formulario (o le dicta al agente) en el jsonb que se guarda, y
 * decidir qué significa cada campo a la hora de sumar. Es aritmética
 * con reglas sobre datos que define el cliente — exactamente el tipo
 * de código que falla en silencio y se descubre cuando un reporte da
 * un número que no cierra.
 *
 * Función pura a propósito: se prueba entera sin credenciales.
 */

export type TipoCampo = "numero" | "entero" | "texto" | "opcion" | "booleano" | "fecha";

/**
 * Qué hace el sistema con el campo. Es la pieza que evita que esto sea
 * un constructor de formularios: sin rol, "12" es un número suelto que
 * nadie sabe si sumar, promediar o restar.
 */
export type RolCampo = "merma" | "conteo" | "medida" | "costo" | "nota";

export interface Campo {
  clave: string;
  label: string;
  tipo: TipoCampo;
  rol: RolCampo;
  unidad?: string | null;
  requerido?: boolean;
  opciones?: string[] | null;
  orden?: number;
  activo?: boolean;
}

export interface Sujeto {
  id: string;
  nombre: string;
  poblacion_inicial?: number | null;
  unidad_poblacion?: string | null;
}

export const ROLES: { valor: RolCampo; label: string; ayuda: string }[] = [
  {
    valor: "merma",
    label: "Merma (se descuenta del total)",
    ayuda:
      "Muertes, unidades rotas, descarte. Se acumula y se resta de la población inicial — de acá sale la tasa.",
  },
  {
    valor: "conteo",
    label: "Conteo (se acumula)",
    ayuda: "Huevos recogidos, piezas producidas, kilos entregados. Se suma en el período.",
  },
  {
    valor: "medida",
    label: "Medida (se promedia)",
    ayuda: "Peso, temperatura, humedad. No tiene sentido sumarla: se promedia y se sigue su curva.",
  },
  {
    valor: "costo",
    label: "Costo",
    ayuda: "Dinero gastado en ese registro. Se suma como los egresos.",
  },
  { valor: "nota", label: "Nota (texto libre)", ayuda: "Observaciones. No entra en ninguna cuenta." },
];

/** Roles que hacen aritmética y por lo tanto exigen un campo numérico.
 *  El mismo criterio está como CHECK en la migración 0051 — acá para
 *  avisar antes, allá para que no entre igual por otra puerta. */
const ROLES_NUMERICOS: RolCampo[] = ["merma", "conteo", "costo"];

const TIPOS_NUMERICOS: TipoCampo[] = ["numero", "entero"];

/** Identificador estable a partir de un nombre escrito por una
 *  persona. Se usa para la URL de la bitácora y para la clave de un
 *  campo: sin acentos, sin espacios, y arrancando con letra porque así
 *  lo exige el CHECK de la migración. */
export function slugificar(texto: string, maximo = 40): string {
  const base = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maximo)
    .replace(/_+$/g, "");

  // Un nombre que era todo emoji o todo acentos puede quedar vacío o
  // empezando con número; ambas cosas rompen el CHECK.
  if (!base) return "campo";
  return /^[a-z]/.test(base) ? base : `c_${base}`.slice(0, maximo);
}

export interface ResultadoValidacion {
  datos: Record<string, string | number | boolean>;
  errores: string[];
}

/**
 * Convierte lo que llega del formulario (todo texto) en el jsonb que
 * se guarda, con los tipos ya resueltos.
 *
 * Los valores vacíos no se guardan como cadena vacía: se omiten. Un
 * `{"muertes": ""}` sumaría como cero y taparía la diferencia entre
 * "ese día no murió ninguno" y "ese día nadie cargó el dato", que es
 * justamente lo que hay que poder distinguir.
 */
export function validarRegistro(
  campos: Campo[],
  entrada: Record<string, unknown>
): ResultadoValidacion {
  const datos: Record<string, string | number | boolean> = {};
  const errores: string[] = [];

  for (const campo of campos) {
    if (campo.activo === false) continue;

    const crudo = entrada[campo.clave];
    const vacio = crudo === undefined || crudo === null || String(crudo).trim() === "";

    if (vacio) {
      if (campo.requerido) errores.push(`Falta "${campo.label}".`);
      continue;
    }

    const texto = String(crudo).trim();

    switch (campo.tipo) {
      case "numero":
      case "entero": {
        // Se acepta la coma decimal: en Perú se escribe 1,5 y un
        // Number("1,5") da NaN sin avisar.
        const n = Number(texto.replace(",", "."));
        if (!Number.isFinite(n)) {
          errores.push(`"${campo.label}" tiene que ser un número (llegó "${texto}").`);
          break;
        }
        if (campo.tipo === "entero" && !Number.isInteger(n)) {
          errores.push(`"${campo.label}" tiene que ser un número entero.`);
          break;
        }
        // Una merma o un conteo negativos no existen y desarman la
        // acumulación: "murieron -5" subiría la población.
        if (ROLES_NUMERICOS.includes(campo.rol) && n < 0) {
          errores.push(`"${campo.label}" no puede ser negativo.`);
          break;
        }
        datos[campo.clave] = n;
        break;
      }

      case "booleano":
        datos[campo.clave] = texto === "1" || texto.toLowerCase() === "true" || texto === "on";
        break;

      case "opcion":
        if (campo.opciones && campo.opciones.length > 0 && !campo.opciones.includes(texto)) {
          errores.push(`"${texto}" no es una opción válida de "${campo.label}".`);
          break;
        }
        datos[campo.clave] = texto;
        break;

      case "fecha":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
          errores.push(`"${campo.label}" tiene que ser una fecha.`);
          break;
        }
        datos[campo.clave] = texto;
        break;

      default:
        datos[campo.clave] = texto;
    }
  }

  return { datos, errores };
}

/** Un campo mal armado se rechaza al definirlo y no al primer registro
 *  que lo use, que es cuando ya hay alguien esperando cargar. */
export function validarCampo(campo: Partial<Campo>): string[] {
  const errores: string[] = [];

  if (!campo.label || !campo.label.trim()) errores.push("El campo necesita un nombre.");

  if (campo.rol && campo.tipo && ROLES_NUMERICOS.includes(campo.rol)) {
    if (!TIPOS_NUMERICOS.includes(campo.tipo)) {
      const rol = ROLES.find((r) => r.valor === campo.rol)?.label ?? campo.rol;
      errores.push(`"${rol}" necesita un campo numérico: no se puede sumar texto.`);
    }
  }

  if (campo.tipo === "opcion" && (!campo.opciones || campo.opciones.length === 0)) {
    errores.push("Un campo de opciones necesita al menos una opción.");
  }

  return errores;
}

export interface ResumenCampo {
  clave: string;
  label: string;
  rol: RolCampo;
  unidad?: string | null;
  /** Suma para merma/conteo/costo, promedio para medida. */
  valor: number;
  /** Cómo se llegó a ese número, para poder rotularlo en pantalla. */
  operacion: "suma" | "promedio";
  minimo?: number;
  maximo?: number;
  /** Cuántos registros aportaron un valor a este campo. */
  aportes: number;
}

const numeros = (registros: Record<string, unknown>[], clave: string): number[] =>
  registros
    .map((r) => r?.[clave])
    .filter((v) => v !== null && v !== undefined && v !== "")
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));

/**
 * Agrega los registros según el rol de cada campo.
 *
 * Un campo `medida` se promedia y no se suma: sumar temperaturas da un
 * número sin significado, y es el error que produce todo constructor
 * de formularios que no distingue.
 */
export function resumirCampos(
  campos: Campo[],
  registros: Record<string, unknown>[]
): ResumenCampo[] {
  const salida: ResumenCampo[] = [];

  for (const campo of campos) {
    if (campo.rol === "nota") continue;

    const vals = numeros(registros, campo.clave);
    if (vals.length === 0) continue;

    const esPromedio = campo.rol === "medida";
    const suma = vals.reduce((a, b) => a + b, 0);

    salida.push({
      clave: campo.clave,
      label: campo.label,
      rol: campo.rol,
      unidad: campo.unidad,
      valor: esPromedio ? Math.round((suma / vals.length) * 100) / 100 : Math.round(suma * 100) / 100,
      operacion: esPromedio ? "promedio" : "suma",
      minimo: esPromedio ? Math.min(...vals) : undefined,
      maximo: esPromedio ? Math.max(...vals) : undefined,
      aportes: vals.length,
    });
  }

  return salida;
}

export interface EstadoSujeto {
  poblacionInicial: number | null;
  mermaAcumulada: number;
  poblacionActual: number | null;
  /** Porcentaje con dos decimales. Null cuando no hay base contra la
   *  cual calcularlo — que no es lo mismo que cero. */
  tasa: number | null;
}

/**
 * La tasa de merma: acumulado contra la población con la que arrancó.
 *
 * Sin población inicial devuelve null y no cero. Un cero afirma que la
 * mortalidad fue nula; null dice que no se sabe, que es la verdad
 * cuando nadie cargó cuántos pollos entraron.
 */
export function estadoDeSujeto(
  poblacionInicial: number | null | undefined,
  mermaAcumulada: number
): EstadoSujeto {
  const inicial =
    poblacionInicial === null || poblacionInicial === undefined || !Number.isFinite(poblacionInicial)
      ? null
      : Number(poblacionInicial);

  const merma = Number.isFinite(mermaAcumulada) ? Math.max(0, mermaAcumulada) : 0;

  return {
    poblacionInicial: inicial,
    mermaAcumulada: merma,
    // No baja de cero: una merma cargada de más no puede dar población
    // negativa, y el dato raro se ve igual en la tasa por encima de 100.
    poblacionActual: inicial === null ? null : Math.max(0, inicial - merma),
    tasa: inicial === null || inicial === 0 ? null : Math.round((merma / inicial) * 10000) / 100,
  };
}

/** Las columnas del reporte de una bitácora, a partir de sus campos.
 *  Es lo que le permite al catálogo de reportes armar la tabla y el
 *  Excel sin saber de antemano qué campos tiene. */
export function columnasDeBitacora(campos: Campo[], usaSujetos: boolean) {
  const fijas = [
    { clave: "fecha", label: "Fecha", tipo: "fecha" as const, ancho: 12 },
    ...(usaSujetos ? [{ clave: "sujeto", label: "Sujeto", tipo: "texto" as const, ancho: 20 }] : []),
  ];

  const propias = campos
    .filter((c) => c.activo !== false)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    .map((c) => ({
      clave: c.clave,
      label: c.unidad ? `${c.label} (${c.unidad})` : c.label,
      tipo:
        c.rol === "costo"
          ? ("dinero" as const)
          : c.tipo === "entero"
            ? ("entero" as const)
            : c.tipo === "numero"
              ? ("numero" as const)
              : ("texto" as const),
      ancho: 16,
    }));

  return [
    ...fijas,
    ...propias,
    { clave: "nota", label: "Nota", tipo: "texto" as const, ancho: 30 },
    { clave: "cargado_por", label: "Cargado por", tipo: "texto" as const, ancho: 22 },
  ];
}
