/**
 * Bitácoras desde la conversación.
 *
 * Esto es lo que vuelve al módulo usable de verdad: nadie entra a una
 * pantalla y llena un formulario todos los días, pero sí manda un
 * mensaje. "Hoy murieron 12 en el galpón 3" tiene que quedar anotado.
 *
 * Las tres herramientas son deliberadamente asimétricas en permisos:
 * definir una bitácora es un cambio de estructura y queda para quien
 * administra; anotar un registro lo hace cualquiera que trabaje.
 */
import { z } from "zod";
import type { AgentTool } from "./types";
import { assertRole, READ_ROLES, WRITE_ROLES } from "./helpers";
import {
  slugificar,
  validarCampo,
  validarRegistro,
  estadoDeSujeto,
  type Campo,
} from "@/lib/bitacoras/modelo";

const ROLES = ["merma", "conteo", "medida", "costo", "nota"] as const;
const TIPOS = ["numero", "entero", "texto", "opcion", "booleano", "fecha"] as const;

const crearSchema = z.object({
  nombre: z.string().min(1).describe('Cómo se llama. Ej: "Mortalidad de pollos".'),
  descripcion: z.string().optional(),
  frecuencia: z.enum(["diaria", "semanal", "mensual", "eventual"]).optional(),
  usa_sujetos: z
    .boolean()
    .optional()
    .describe(
      "true si se anota sobre algo en particular (un galpón, un lote, una máquina). false si es del negocio entero."
    ),
  sujeto_label: z
    .string()
    .optional()
    .describe('Cómo se llama eso que se sigue. Ej: "Galpón", "Lote", "Máquina".'),
  campos: z
    .array(
      z.object({
        label: z.string().min(1).describe('Nombre visible del campo. Ej: "Muertes".'),
        tipo: z.enum(TIPOS).optional(),
        rol: z
          .enum(ROLES)
          .optional()
          .describe(
            "merma: se acumula y se descuenta de la población, produce la tasa (muertes, descarte). " +
              "conteo: se suma (huevos, piezas). " +
              "medida: se promedia, NO se suma (peso, temperatura). " +
              "costo: dinero. nota: texto libre."
          ),
        unidad: z.string().optional(),
        requerido: z.boolean().optional(),
        opciones: z.array(z.string()).optional(),
      })
    )
    .min(1)
    .describe("Qué se anota en cada registro."),
});

export const crearBitacora: AgentTool<z.infer<typeof crearSchema>> = {
  name: "crear_bitacora",
  description:
    "Crea un seguimiento personalizado para algo que este negocio necesita anotar y que no está en el sistema " +
    "(mortalidad de animales, temperatura de una cámara, producción diaria, horas de una máquina). " +
    "Define los campos y desde ahí el negocio puede cargar registros, ver gráficas y bajar el Excel. " +
    "IMPORTANTE: antes de llamarla, confirmá con la persona el nombre y los campos — crear una bitácora " +
    "es un cambio de estructura y una mal armada después hay que rehacerla.",
  inputSchema: crearSchema,
  requiredRoles: ["owner", "admin", "manager"],
  async execute(input, context) {
    const parsed = crearSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const usaSujetos = parsed.usa_sujetos ?? true;

    // Se valida todo antes de escribir: una bitácora creada a medias,
    // con la mitad de los campos, es peor que un error.
    const claves = new Set<string>();
    for (const c of parsed.campos) {
      const errores = validarCampo({
        label: c.label,
        tipo: c.tipo ?? "numero",
        rol: c.rol ?? "medida",
        opciones: c.opciones,
      });
      if (errores.length > 0) return { success: false, error: errores[0] };

      const clave = slugificar(c.label);
      if (claves.has(clave)) {
        return {
          success: false,
          error: `Dos campos quedarían con la misma clave a partir de "${c.label}". Cambiá uno de los nombres.`,
        };
      }
      claves.add(clave);
    }

    const { data: bitacora, error } = await context.supabase
      .from("bitacoras")
      .insert({
        organization_id: context.organizationId,
        name: parsed.nombre,
        slug: slugificar(parsed.nombre),
        description: parsed.descripcion ?? null,
        frecuencia: parsed.frecuencia ?? "diaria",
        usa_sujetos: usaSujetos,
        sujeto_label: usaSujetos ? (parsed.sujeto_label ?? "Sujeto") : "Sujeto",
      })
      .select("id, name, sujeto_label")
      .single();

    if (error || !bitacora) {
      return {
        success: false,
        error:
          error?.code === "23505"
            ? `Ya existe una bitácora que se llama parecido a "${parsed.nombre}".`
            : (error?.message ?? "No se pudo crear la bitácora."),
      };
    }

    const { error: errCampos } = await context.supabase.from("bitacora_campos").insert(
      parsed.campos.map((c, i) => ({
        bitacora_id: bitacora.id,
        clave: slugificar(c.label),
        label: c.label,
        tipo: c.tipo ?? "numero",
        rol: c.rol ?? "medida",
        unidad: c.unidad ?? null,
        requerido: c.requerido ?? false,
        opciones: c.tipo === "opcion" ? (c.opciones ?? null) : null,
        orden: i,
      }))
    );

    if (errCampos) {
      // Sin campos la bitácora no sirve para nada y quedaría como
      // basura en la lista.
      await context.supabase.from("bitacoras").delete().eq("id", bitacora.id);
      return { success: false, error: errCampos.message };
    }

    return {
      success: true,
      data: {
        id: bitacora.id,
        nombre: bitacora.name,
        campos: parsed.campos.map((c) => c.label),
        siguiente: usaSujetos
          ? `Falta cargar al menos un ${bitacora.sujeto_label.toLowerCase()}, con cuántos arranca, para poder calcular la tasa.`
          : "Ya se puede empezar a anotar.",
      },
    };
  },
};

const anotarSchema = z.object({
  bitacora: z.string().min(1).describe("Nombre o parte del nombre de la bitácora."),
  sujeto: z
    .string()
    .optional()
    .describe('Sobre cuál se anota. Ej: "Galpón 3". Se busca por nombre.'),
  fecha: z.string().optional().describe("YYYY-MM-DD. Si no viene, hoy."),
  valores: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
    .describe(
      "Los datos del registro, por nombre de campo. Ej: { muertes: 12, peso: 2.4 }. " +
        "Usá las claves que devolvió consultar_bitacora."
    ),
  nota: z.string().optional(),
});

export const anotarEnBitacora: AgentTool<z.infer<typeof anotarSchema>> = {
  name: "anotar_en_bitacora",
  description:
    "Carga un registro en una bitácora del negocio. Es lo que hay que usar cuando alguien dice algo como " +
    '"hoy murieron 12 en el galpón 3", "la cámara marcó -18 grados" o "salieron 340 panes". ' +
    "Si no sabés qué campos tiene la bitácora, llamá primero a consultar_bitacora.",
  inputSchema: anotarSchema,
  requiredRoles: WRITE_ROLES,
  async execute(input, context) {
    const parsed = anotarSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    const { data: bitacoras } = await context.supabase
      .from("bitacoras")
      .select("id, name, usa_sujetos, sujeto_label")
      .eq("organization_id", context.organizationId)
      .ilike("name", `%${parsed.bitacora}%`)
      .limit(5);

    if (!bitacoras || bitacoras.length === 0) {
      return { success: false, error: `No encontré una bitácora que se llame "${parsed.bitacora}".` };
    }
    // Con varias coincidencias no se elige por el agente: anotar en la
    // bitácora equivocada ensucia dos series a la vez.
    if (bitacoras.length > 1) {
      return {
        success: false,
        error: `Hay varias que coinciden: ${bitacoras.map((b) => b.name).join(", ")}. ¿Cuál?`,
      };
    }

    const bitacora = bitacoras[0];

    let sujetoId: string | null = null;
    if (parsed.sujeto) {
      const { data: sujetos } = await context.supabase
        .from("bitacora_sujetos")
        .select("id, nombre")
        .eq("bitacora_id", bitacora.id)
        .ilike("nombre", `%${parsed.sujeto}%`)
        .limit(5);

      if (!sujetos || sujetos.length === 0) {
        return {
          success: false,
          error: `No encontré "${parsed.sujeto}" en ${bitacora.name}. Los que hay hay que crearlos desde la pantalla de la bitácora.`,
        };
      }
      if (sujetos.length > 1) {
        return {
          success: false,
          error: `Hay varios que coinciden: ${sujetos.map((s) => s.nombre).join(", ")}. ¿Cuál?`,
        };
      }
      sujetoId = sujetos[0].id;
    } else if (bitacora.usa_sujetos) {
      return {
        success: false,
        error: `${bitacora.name} se anota por ${bitacora.sujeto_label.toLowerCase()}. ¿Sobre cuál es este registro?`,
      };
    }

    const { data: campos } = await context.supabase
      .from("bitacora_campos")
      .select("clave, label, tipo, rol, unidad, requerido, opciones, orden, activo")
      .eq("bitacora_id", bitacora.id)
      .order("orden");

    // El modelo puede haber usado la etiqueta ("Muertes") en vez de la
    // clave ("muertes"); se aceptan las dos para no fallar por una
    // mayúscula.
    const porClave: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed.valores)) {
      const campo = ((campos ?? []) as Campo[]).find(
        (c) => c.clave === k || c.label.toLowerCase() === k.toLowerCase() || slugificar(k) === c.clave
      );
      if (campo) porClave[campo.clave] = v;
    }

    const { datos, errores } = validarRegistro((campos ?? []) as Campo[], porClave);
    if (errores.length > 0) return { success: false, error: errores.join(" ") };
    if (Object.keys(datos).length === 0) {
      return {
        success: false,
        error: `No reconocí ninguno de esos datos como campo de ${bitacora.name}. Los campos son: ${((campos ?? []) as Campo[])
          .filter((c) => c.activo !== false)
          .map((c) => c.label)
          .join(", ")}.`,
      };
    }

    const { data: registro, error } = await context.supabase
      .from("bitacora_registros")
      .insert({
        organization_id: context.organizationId,
        bitacora_id: bitacora.id,
        sujeto_id: sujetoId,
        fecha: parsed.fecha ?? new Date().toISOString().slice(0, 10),
        datos,
        nota: parsed.nota ?? null,
      })
      .select("id, fecha")
      .single();

    if (error) return { success: false, error: error.message };

    return {
      success: true,
      data: { id: registro.id, bitacora: bitacora.name, fecha: registro.fecha, anotado: datos },
    };
  },
};

const consultarSchema = z.object({
  bitacora: z
    .string()
    .optional()
    .describe("Nombre o parte del nombre. Sin esto, lista todas las bitácoras del negocio."),
});

export const consultarBitacora: AgentTool<z.infer<typeof consultarSchema>> = {
  name: "consultar_bitacora",
  description:
    "Lista las bitácoras del negocio, o —si se nombra una— devuelve sus campos y el estado de cada sujeto: " +
    "población inicial, merma acumulada y tasa. Sirve para responder '¿cómo viene la mortalidad?' y para " +
    "saber qué campos usar antes de anotar.",
  inputSchema: consultarSchema,
  requiredRoles: READ_ROLES,
  async execute(input, context) {
    const parsed = consultarSchema.parse(input);
    await assertRole(context, this.requiredRoles);

    if (!parsed.bitacora) {
      const { data } = await context.supabase
        .from("bitacoras")
        .select("id, name, description, frecuencia, sujeto_label")
        .eq("organization_id", context.organizationId)
        .eq("activa", true)
        .order("name")
        .limit(50);

      return { success: true, data: { bitacoras: data ?? [] } };
    }

    const { data: bitacoras } = await context.supabase
      .from("bitacoras")
      .select("id, name, description, frecuencia, usa_sujetos, sujeto_label")
      .eq("organization_id", context.organizationId)
      .ilike("name", `%${parsed.bitacora}%`)
      .limit(5);

    if (!bitacoras || bitacoras.length === 0) {
      return { success: false, error: `No encontré una bitácora que se llame "${parsed.bitacora}".` };
    }
    if (bitacoras.length > 1) {
      return {
        success: true,
        data: { coincidencias: bitacoras.map((b) => b.name), aclarar: "¿Cuál de estas?" },
      };
    }

    const bitacora = bitacoras[0];

    const [{ data: campos }, { data: estados }] = await Promise.all([
      context.supabase
        .from("bitacora_campos")
        .select("clave, label, tipo, rol, unidad, requerido, opciones")
        .eq("bitacora_id", bitacora.id)
        .eq("activo", true)
        .order("orden"),
      context.supabase.rpc("bitacora_estado_sujetos", {
        p_bitacora_id: bitacora.id,
        p_desde: null,
        p_hasta: null,
      }),
    ]);

    const sujetos = ((estados ?? []) as Array<Record<string, unknown>>).map((s) => {
      const e = estadoDeSujeto(
        s.poblacion_inicial === null ? null : Number(s.poblacion_inicial),
        Number(s.merma_acumulada ?? 0)
      );
      return {
        nombre: s.sujeto,
        poblacion_inicial: e.poblacionInicial,
        merma_acumulada: e.mermaAcumulada,
        poblacion_actual: e.poblacionActual,
        // Null y no cero cuando no hay población cargada: cero
        // afirmaría que no murió ninguno.
        tasa_pct: e.tasa,
        registros: Number(s.registros ?? 0),
        ultimo_registro: s.ultimo_registro,
        dias_sin_cargar: s.dias_sin_cargar,
      };
    });

    return {
      success: true,
      data: {
        id: bitacora.id,
        nombre: bitacora.name,
        frecuencia: bitacora.frecuencia,
        se_anota_por: bitacora.usa_sujetos ? bitacora.sujeto_label : null,
        campos: campos ?? [],
        sujetos,
      },
    };
  },
};
