/**
 * Consulta de DNI y RUC contra RENIEC / SUNAT.
 *
 * No hay una API oficial y gratuita para esto en Perú: todos los
 * proveedores del mercado son intermediarios que revenden la consulta.
 * Por eso esto es un adaptador y no una integración: el negocio elige
 * con cuál va, y cambiar de proveedor es cambiar una variable de
 * entorno, no reescribir el módulo.
 *
 * Sin token configurado no falla: devuelve "no disponible" y el
 * formulario pide el nombre a mano. Una caja no puede quedarse sin
 * poder vender porque venció una suscripción a una API.
 */
import { dniValido, rucValido, type TipoDoc } from "./documento";

export interface Identidad {
  tipo: TipoDoc;
  numero: string;
  /** Nombre completo (DNI) o razón social (RUC). */
  nombre: string;
  direccion?: string | null;
  /** Sólo RUC: si está activo y habido ante SUNAT. */
  estado?: string | null;
  condicion?: string | null;
}

export type ResultadoIdentidad =
  | { ok: true; identidad: Identidad }
  | { ok: false; motivo: string; sinProveedor?: boolean };

type Proveedor = "apis_net_pe" | "decolecta" | "apiperu";

/** Qué proveedor usar. Se lee del entorno para que cambiarlo no
 *  necesite un despliegue de código. */
function proveedorConfigurado(): { proveedor: Proveedor; token: string } | null {
  const token = process.env.IDENTIDAD_API_TOKEN;
  if (!token) return null;

  const proveedor = (process.env.IDENTIDAD_PROVEEDOR ?? "apis_net_pe") as Proveedor;
  return { proveedor, token };
}

/** Cada proveedor tiene su URL y su forma de mandar el token. Las
 *  diferencias viven acá y no se filtran al resto del módulo. */
function endpointDe(proveedor: Proveedor, tipo: "dni" | "ruc", numero: string) {
  switch (proveedor) {
    case "apis_net_pe":
      return {
        url:
          tipo === "dni"
            ? `https://api.apis.net.pe/v2/reniec/dni?numero=${numero}`
            : `https://api.apis.net.pe/v2/sunat/ruc?numero=${numero}`,
        header: (t: string) => ({ Authorization: `Bearer ${t}` }),
      };
    case "decolecta":
      return {
        url:
          tipo === "dni"
            ? `https://api.decolecta.com/v1/reniec/dni?numero=${numero}`
            : `https://api.decolecta.com/v1/sunat/ruc?numero=${numero}`,
        header: (t: string) => ({ Authorization: `Bearer ${t}` }),
      };
    case "apiperu":
      return {
        url: `https://dniruc.apisperu.com/api/v1/${tipo}/${numero}`,
        // Este manda el token por query string, no por header.
        header: () => ({}),
        query: (t: string) => `?token=${encodeURIComponent(t)}`,
      };
  }
}

/**
 * Normaliza lo que devuelve cada proveedor a una sola forma.
 *
 * Los tres devuelven campos con nombres distintos para lo mismo
 * (`nombres`+`apellidoPaterno` contra `nombre_completo` contra
 * `full_name`), así que se prueban todas las variantes conocidas en
 * vez de asumir una.
 */
function normalizar(tipo: "dni" | "ruc", numero: string, datos: Record<string, unknown>): Identidad | null {
  const texto = (...claves: string[]): string => {
    for (const k of claves) {
      const v = datos[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return "";
  };

  if (tipo === "ruc") {
    const nombre = texto("razonSocial", "razon_social", "nombre", "name");
    if (!nombre) return null;
    return {
      tipo: "ruc",
      numero,
      nombre,
      direccion: texto("direccion", "address", "direccion_completa") || null,
      estado: texto("estado", "status") || null,
      condicion: texto("condicion", "condition") || null,
    };
  }

  // Algunos devuelven el nombre entero, otros los tres pedazos.
  const completo = texto("nombreCompleto", "nombre_completo", "full_name");
  if (completo) return { tipo: "dni", numero, nombre: completo };

  const nombres = texto("nombres", "first_name");
  const paterno = texto("apellidoPaterno", "apellido_paterno", "first_last_name");
  const materno = texto("apellidoMaterno", "apellido_materno", "second_last_name");

  const armado = [nombres, paterno, materno].filter(Boolean).join(" ").trim();
  return armado ? { tipo: "dni", numero, nombre: armado } : null;
}

/**
 * Busca un DNI o un RUC.
 *
 * El formato se valida antes de salir a la red: un RUC con el dígito
 * verificador mal no existe, y gastar una consulta (que se cobra) para
 * confirmarlo no tiene sentido.
 */
export async function consultarIdentidad(
  tipo: TipoDoc,
  numeroCrudo: string
): Promise<ResultadoIdentidad> {
  const numero = (numeroCrudo ?? "").trim();

  if (tipo !== "dni" && tipo !== "ruc") {
    return {
      ok: false,
      motivo: "Sólo se pueden consultar DNI y RUC. El resto se carga a mano.",
      sinProveedor: true,
    };
  }

  if (tipo === "dni" && !dniValido(numero)) {
    return { ok: false, motivo: "El DNI tiene que ser de ocho dígitos." };
  }
  if (tipo === "ruc" && !rucValido(numero)) {
    return { ok: false, motivo: "Ese RUC no es válido — revisá el número." };
  }

  const config = proveedorConfigurado();
  if (!config) {
    return {
      ok: false,
      motivo: "No hay servicio de consulta configurado. Escribí el nombre a mano.",
      sinProveedor: true,
    };
  }

  const ep = endpointDe(config.proveedor, tipo, numero);
  const url = ep.url + ("query" in ep && ep.query ? ep.query(config.token) : "");

  try {
    // Con timeout: si el proveedor se cuelga, la caja no puede
    // quedarse esperando. Cinco segundos es más de lo que tarda
    // cualquiera de estos y menos de lo que aguanta alguien parado
    // frente al mostrador.
    const respuesta = await fetch(url, {
      headers: { Accept: "application/json", ...ep.header(config.token) },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });

    if (respuesta.status === 404) {
      return { ok: false, motivo: `No se encontró el ${tipo.toUpperCase()} ${numero}.` };
    }
    if (respuesta.status === 401 || respuesta.status === 403) {
      return {
        ok: false,
        motivo: "El servicio de consulta rechazó las credenciales. Cargá el nombre a mano.",
        sinProveedor: true,
      };
    }
    if (!respuesta.ok) {
      return {
        ok: false,
        motivo: `El servicio de consulta respondió ${respuesta.status}. Cargá el nombre a mano.`,
        sinProveedor: true,
      };
    }

    const datos = (await respuesta.json()) as Record<string, unknown>;
    const identidad = normalizar(tipo, numero, datos);

    if (!identidad) {
      return { ok: false, motivo: "El servicio respondió sin el nombre. Cargalo a mano." };
    }

    return { ok: true, identidad };
  } catch (e) {
    // Un timeout o una caída del proveedor no puede impedir vender.
    const esTimeout = e instanceof Error && e.name === "TimeoutError";
    return {
      ok: false,
      motivo: esTimeout
        ? "El servicio de consulta tardó demasiado. Cargá el nombre a mano."
        : "No se pudo consultar. Cargá el nombre a mano.",
      sinProveedor: true,
    };
  }
}
