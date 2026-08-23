// El modelo de bitácoras. Lo que se prueba acá no es "que funcione"
// sino que no mienta: que un dato faltante no se cuente como cero, que
// una temperatura no se sume, y que la tasa de mortalidad diga "no sé"
// cuando no hay contra qué compararla.
import { describe, it, expect } from "vitest";
import {
  slugificar,
  validarRegistro,
  validarCampo,
  resumirCampos,
  estadoDeSujeto,
  columnasDeBitacora,
  type Campo,
} from "@/lib/bitacoras/modelo";

const campo = (over: Partial<Campo> = {}): Campo => ({
  clave: "muertes",
  label: "Muertes",
  tipo: "entero",
  rol: "merma",
  ...over,
});

describe("slugificar", () => {
  it("saca acentos, espacios y mayúsculas", () => {
    expect(slugificar("Mortalidad de Pollos")).toBe("mortalidad_de_pollos");
    expect(slugificar("Producción diaria")).toBe("produccion_diaria");
  });

  it("nunca devuelve algo que empiece con número", () => {
    // El CHECK de la migración exige que arranque con letra.
    expect(slugificar("2024 ventas")).toMatch(/^[a-z]/);
  });

  it("no devuelve vacío aunque el nombre sea todo símbolos", () => {
    expect(slugificar("🐔🐔🐔")).toBe("campo");
    expect(slugificar("   ")).toBe("campo");
  });

  it("no deja guiones bajos colgando al recortar", () => {
    expect(slugificar("a".repeat(50))).not.toMatch(/_$/);
    expect(slugificar("nombre muy largo con espacios repetidos", 12)).not.toMatch(/_$/);
  });
});

describe("validarRegistro — vacíos", () => {
  it("un campo vacío se omite, no se guarda como cero", () => {
    // "no murió ninguno" y "nadie cargó el dato" no son lo mismo, y
    // guardar 0 los vuelve indistinguibles para siempre.
    const { datos, errores } = validarRegistro([campo()], { muertes: "" });
    expect(datos).not.toHaveProperty("muertes");
    expect(errores).toHaveLength(0);
  });

  it("un cero explícito sí se guarda", () => {
    const { datos } = validarRegistro([campo()], { muertes: "0" });
    expect(datos.muertes).toBe(0);
  });

  it("reclama los campos obligatorios que faltan", () => {
    const { errores } = validarRegistro([campo({ requerido: true })], {});
    expect(errores[0]).toMatch(/Falta "Muertes"/);
  });

  it("los campos desactivados se ignoran aunque vengan en el formulario", () => {
    const { datos } = validarRegistro([campo({ activo: false })], { muertes: "5" });
    expect(datos).toEqual({});
  });
});

describe("validarRegistro — números", () => {
  it("acepta la coma decimal", () => {
    // En Perú se escribe 1,5 y Number("1,5") da NaN sin avisar.
    const { datos } = validarRegistro([campo({ clave: "peso", tipo: "numero", rol: "medida" })], {
      peso: "2,35",
    });
    expect(datos.peso).toBe(2.35);
  });

  it("rechaza texto donde espera número", () => {
    const { errores } = validarRegistro([campo()], { muertes: "muchas" });
    expect(errores[0]).toMatch(/tiene que ser un número/);
  });

  it("rechaza decimales en un campo entero", () => {
    const { errores } = validarRegistro([campo()], { muertes: "3.5" });
    expect(errores[0]).toMatch(/entero/);
  });

  it("rechaza una merma negativa", () => {
    // "murieron -5" subiría la población.
    const { errores, datos } = validarRegistro([campo()], { muertes: "-5" });
    expect(errores[0]).toMatch(/no puede ser negativo/);
    expect(datos).not.toHaveProperty("muertes");
  });

  it("una medida sí puede ser negativa", () => {
    // Una cámara de frío a -18 °C es un dato perfectamente válido.
    const { datos, errores } = validarRegistro(
      [campo({ clave: "temp", tipo: "numero", rol: "medida" })],
      { temp: "-18" }
    );
    expect(errores).toHaveLength(0);
    expect(datos.temp).toBe(-18);
  });
});

describe("validarRegistro — otros tipos", () => {
  it("valida contra la lista de opciones", () => {
    const c = campo({ clave: "clima", tipo: "opcion", rol: "nota", opciones: ["Sol", "Lluvia"] });
    expect(validarRegistro([c], { clima: "Sol" }).datos.clima).toBe("Sol");
    expect(validarRegistro([c], { clima: "Nieve" }).errores[0]).toMatch(/no es una opción válida/);
  });

  it("el checkbox no marcado no llega y el marcado sí", () => {
    const c = campo({ clave: "vacunado", tipo: "booleano", rol: "nota" });
    expect(validarRegistro([c], { vacunado: "on" }).datos.vacunado).toBe(true);
    expect(validarRegistro([c], {}).datos).toEqual({});
  });

  it("rechaza una fecha mal escrita", () => {
    const c = campo({ clave: "ingreso", tipo: "fecha", rol: "nota" });
    expect(validarRegistro([c], { ingreso: "01/03/2026" }).errores[0]).toMatch(/fecha/);
    expect(validarRegistro([c], { ingreso: "2026-03-01" }).errores).toHaveLength(0);
  });
});

describe("validarCampo", () => {
  it("no deja definir una merma sobre un campo de texto", () => {
    const errores = validarCampo({ label: "Muertes", tipo: "texto", rol: "merma" });
    expect(errores[0]).toMatch(/no se puede sumar texto/);
  });

  it("no deja un campo de opciones sin opciones", () => {
    const errores = validarCampo({ label: "Clima", tipo: "opcion", rol: "nota", opciones: [] });
    expect(errores[0]).toMatch(/al menos una opción/);
  });

  it("una medida de texto es válida", () => {
    expect(validarCampo({ label: "Observación", tipo: "texto", rol: "nota" })).toHaveLength(0);
  });
});

describe("resumirCampos", () => {
  const campos = [
    campo({ clave: "muertes", label: "Muertes", rol: "merma" }),
    campo({ clave: "huevos", label: "Huevos", rol: "conteo" }),
    campo({ clave: "peso", label: "Peso", tipo: "numero", rol: "medida", unidad: "kg" }),
    campo({ clave: "obs", label: "Observación", tipo: "texto", rol: "nota" }),
  ];

  const registros = [
    { muertes: 10, huevos: 100, peso: 2.0, obs: "todo bien" },
    { muertes: 5, huevos: 120, peso: 2.4, obs: "" },
    { muertes: 3, huevos: 90, peso: 2.2 },
  ];

  it("suma las mermas y los conteos", () => {
    const r = resumirCampos(campos, registros);
    expect(r.find((x) => x.clave === "muertes")).toMatchObject({ valor: 18, operacion: "suma" });
    expect(r.find((x) => x.clave === "huevos")).toMatchObject({ valor: 310, operacion: "suma" });
  });

  it("promedia las medidas en vez de sumarlas", () => {
    // Sumar temperaturas o pesos da un número sin significado. Es el
    // error clásico de cualquier constructor de formularios genérico.
    const peso = resumirCampos(campos, registros).find((x) => x.clave === "peso")!;
    expect(peso.operacion).toBe("promedio");
    expect(peso.valor).toBe(2.2);
    expect(peso.minimo).toBe(2);
    expect(peso.maximo).toBe(2.4);
  });

  it("no resume las notas", () => {
    expect(resumirCampos(campos, registros).find((x) => x.clave === "obs")).toBeUndefined();
  });

  it("los días sin dato no bajan el promedio", () => {
    // El tercer registro no trae peso; el promedio tiene que ser sobre
    // los dos que sí, no sobre tres con un cero inventado.
    const r = resumirCampos(campos, [{ peso: 2 }, { peso: 4 }, { muertes: 1 }]);
    const peso = r.find((x) => x.clave === "peso")!;
    expect(peso.valor).toBe(3);
    expect(peso.aportes).toBe(2);
  });

  it("un campo sin ningún dato no aparece", () => {
    expect(resumirCampos(campos, [{ muertes: 1 }]).map((x) => x.clave)).toEqual(["muertes"]);
  });
});

describe("estadoDeSujeto", () => {
  it("calcula la tasa de mortalidad sobre la población inicial", () => {
    const e = estadoDeSujeto(5000, 125);
    expect(e.poblacionActual).toBe(4875);
    expect(e.tasa).toBe(2.5);
  });

  it("sin población inicial la tasa es null, no cero", () => {
    // Cero afirma que no murió ninguno; null dice que no se sabe.
    const e = estadoDeSujeto(null, 125);
    expect(e.tasa).toBeNull();
    expect(e.poblacionActual).toBeNull();
    expect(e.mermaAcumulada).toBe(125);
  });

  it("una población inicial en cero tampoco produce una tasa", () => {
    expect(estadoDeSujeto(0, 10).tasa).toBeNull();
  });

  it("la población no baja de cero aunque la merma se pase", () => {
    const e = estadoDeSujeto(100, 130);
    expect(e.poblacionActual).toBe(0);
    // La tasa por encima de 100 deja el dato raro a la vista en vez de
    // taparlo.
    expect(e.tasa).toBe(130);
  });

  it("redondea la tasa a dos decimales", () => {
    expect(estadoDeSujeto(3000, 47).tasa).toBe(1.57);
  });
});

describe("columnasDeBitacora", () => {
  const campos = [
    campo({ clave: "muertes", label: "Muertes", rol: "merma", orden: 2 }),
    campo({ clave: "peso", label: "Peso", tipo: "numero", rol: "medida", unidad: "kg", orden: 1 }),
    campo({ clave: "alimento", label: "Alimento", tipo: "numero", rol: "costo", orden: 3 }),
  ];

  it("respeta el orden declarado", () => {
    const cols = columnasDeBitacora(campos, true).map((c) => c.clave);
    expect(cols.indexOf("peso")).toBeLessThan(cols.indexOf("muertes"));
  });

  it("pone la unidad en la etiqueta", () => {
    const peso = columnasDeBitacora(campos, true).find((c) => c.clave === "peso")!;
    expect(peso.label).toBe("Peso (kg)");
  });

  it("un campo de costo se formatea como dinero", () => {
    const a = columnasDeBitacora(campos, true).find((c) => c.clave === "alimento")!;
    expect(a.tipo).toBe("dinero");
  });

  it("sin sujetos no agrega esa columna", () => {
    expect(columnasDeBitacora(campos, false).map((c) => c.clave)).not.toContain("sujeto");
    expect(columnasDeBitacora(campos, true).map((c) => c.clave)).toContain("sujeto");
  });

  it("los campos desactivados no van al reporte", () => {
    const cols = columnasDeBitacora([...campos, campo({ clave: "viejo", activo: false })], true);
    expect(cols.map((c) => c.clave)).not.toContain("viejo");
  });
});
