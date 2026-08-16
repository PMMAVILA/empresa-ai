// Diagnóstico de los proveedores de IA.
//
//   npm run diagnostico
//
// Prueba cada proveedor con una llamada mínima real y dice qué pasa
// con cada uno. No imprime ninguna clave: solo si está cargada, de qué
// archivo salió, y qué respondió el servidor.
//
// Existe porque "la IA no funciona" tiene muchas causas que desde la
// app se ven idénticas: falta la clave, la clave es inválida, se acabó
// la cuota, el modelo no existe, o el archivo tiene un problema de
// formato que en Windows es invisible en el Bloc de notas.

import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const TIMEOUT_MS = 15_000;

// Orden de precedencia de Next en `next dev` (el último gana).
// Se leen TODOS y se fusionan: buscar sólo en .env.local hacía que un
// .env con las claves quedara invisible para el diagnóstico aunque la
// app sí lo estuviera cargando.
const ARCHIVOS_ENV = [".env", ".env.development", ".env.local", ".env.development.local"];

const avisos = [];

function parsear(texto, archivo) {
  const env = {};
  // El Bloc de notas de Windows y `Out-File -Encoding utf8` escriben un
  // BOM invisible al principio. Sin sacarlo, la PRIMERA variable del
  // archivo queda con un carácter fantasma pegado al nombre y no la
  // encuentra nadie.
  if (texto.charCodeAt(0) === 0xfeff) {
    avisos.push(
      `${archivo}: empieza con un BOM (carácter invisible). Lo ignoro acá, ` +
        `pero conviene volver a guardarlo como UTF-8 sin BOM.`
    );
    texto = texto.slice(1);
  }
  texto.split(/\r?\n/).forEach((linea, i) => {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith("#")) return;
    const corte = limpia.indexOf("=");
    if (corte === -1) return;

    const nombre = limpia.slice(0, corte).trim();
    let valor = limpia.slice(corte + 1).trim();

    if (/^["'].*["']$/.test(valor)) {
      avisos.push(
        `${archivo} línea ${i + 1}: ${nombre} está entre comillas. ` +
          `Se las saco, pero no van en un archivo .env.`
      );
      valor = valor.slice(1, -1);
    }
    if (/\s/.test(valor) && valor) {
      avisos.push(
        `${archivo} línea ${i + 1}: ${nombre} tiene un espacio en el valor. ` +
          `Suele ser un error de copiado y rompe la clave.`
      );
    }
    if (nombre !== nombre.replace(/[^\w]/g, "")) {
      avisos.push(
        `${archivo} línea ${i + 1}: el nombre "${nombre}" tiene caracteres raros.`
      );
    }
    env[nombre] = valor;
  });
  return env;
}

function cargarEnv() {
  const env = {};
  const origen = {}; // qué archivo terminó definiendo cada variable
  const encontrados = [];

  for (const archivo of ARCHIVOS_ENV) {
    let texto;
    try {
      texto = readFileSync(resolve(process.cwd(), archivo), "utf8");
    } catch {
      continue;
    }
    encontrados.push(archivo);
    const parcial = parsear(texto, archivo);
    for (const [k, v] of Object.entries(parcial)) {
      env[k] = v;
      origen[k] = archivo;
    }
  }

  // Trampa clásica de Windows: el Bloc de notas agrega .txt al guardar
  // y el Explorador oculta la extensión, así que el archivo "se ve"
  // bien pero ningún programa lo encuentra.
  try {
    for (const f of readdirSync(process.cwd())) {
      if (/^\.env.*\.(txt|env)$/i.test(f)) {
        avisos.push(
          `Encontré "${f}". Ese nombre no lo lee nadie — probablemente el ` +
            `Bloc de notas le agregó la extensión al guardar. Renombralo a .env.local`
        );
      }
    }
  } catch {
    /* sin permisos de lectura del directorio: no es crítico */
  }

  return { env, origen, encontrados };
}

async function pedir(url, opciones) {
  const res = await fetch(url, { ...opciones, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return { ok: res.ok, status: res.status, cuerpo: await res.text() };
}

const cuerpoOpenAI = (model) => ({
  model,
  messages: [{ role: "user", content: "ping" }],
  max_tokens: 1,
});

function definirProveedores(env) {
  return [
    {
      nombre: "Groq",
      clave: "GROQ_API_KEY",
      modelo: env.GROQ_MODEL || "llama-3.3-70b-versatile",
      probar: (v, m) =>
        pedir("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${v}`, "Content-Type": "application/json" },
          body: JSON.stringify(cuerpoOpenAI(m)),
        }),
      comoObtener: "https://console.groq.com/keys",
    },
    {
      nombre: "Gemini",
      clave: "GEMINI_API_KEY",
      modelo: env.GEMINI_MODEL || "gemini-3.6-flash",
      probar: (v, m) =>
        pedir(
          `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${v}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ text: "ping" }] }] }),
          }
        ),
      comoObtener: "https://aistudio.google.com/apikey",
    },
    {
      nombre: "Mistral",
      clave: "MISTRAL_API_KEY",
      modelo: env.MISTRAL_MODEL || "mistral-large-latest",
      probar: (v, m) =>
        pedir("https://api.mistral.ai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${v}`, "Content-Type": "application/json" },
          body: JSON.stringify(cuerpoOpenAI(m)),
        }),
      comoObtener: "https://console.mistral.ai/api-keys",
    },
    {
      nombre: "Nemotron",
      clave: "NVIDIA_API_KEY",
      modelo: env.NEMOTRON_MODEL,
      requiereModelo: "NEMOTRON_MODEL",
      probar: (v, m) =>
        pedir("https://integrate.api.nvidia.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${v}`, "Content-Type": "application/json" },
          body: JSON.stringify(cuerpoOpenAI(m)),
        }),
      comoObtener: "https://build.nvidia.com",
    },
  ];
}

function explicar(status, cuerpo) {
  const recorte = cuerpo.replace(/\s+/g, " ").slice(0, 160);
  if (/api[ _-]?key not valid|invalid api key|api key expired|incorrect api key/i.test(cuerpo))
    return ["CLAVE INVÁLIDA", "El proveedor dice que la clave no sirve."];
  if (status === 401 || status === 403)
    return ["CLAVE INVÁLIDA", "La clave no es válida o fue revocada."];
  if (status === 429)
    return ["SIN CUOTA", "La clave sirve pero se agotó el cupo. Alcanza con que otro proveedor ande."];
  if (status === 404)
    return ["MODELO INEXISTENTE", `Ese modelo no existe en este proveedor. ${recorte}`];
  if (status >= 500) return ["CAÍDO", "Falla del proveedor, no de tu configuración."];
  return [`HTTP ${status}`, recorte];
}

// ── Informe ────────────────────────────────────────────────────
const { env, origen, encontrados } = cargarEnv();

console.log("\n══ Diagnóstico de proveedores de IA ══\n");
console.log(`Carpeta: ${process.cwd()}`);

if (encontrados.length === 0) {
  console.log("\n✗ No hay ningún archivo de variables en esta carpeta.");
  console.log(`  Busqué: ${ARCHIVOS_ENV.join(", ")}`);
  console.log("  Puede que el servidor corra desde otra carpeta del proyecto.\n");
  process.exit(1);
}
console.log(`Archivos leídos: ${encontrados.join(", ")}\n`);

if (avisos.length) {
  console.log("⚠ Problemas de formato detectados:");
  for (const a of avisos) console.log(`  · ${a}`);
  console.log();
}

const proveedores = definirProveedores(env);
let algunoFunciona = false;

for (const p of proveedores) {
  const valor = env[p.clave];
  const desde = origen[p.clave] ? ` [${origen[p.clave]}]` : "";

  if (!valor) {
    console.log(`○ ${p.nombre.padEnd(9)} sin configurar (falta ${p.clave})`);
    continue;
  }
  if (p.requiereModelo && !p.modelo) {
    console.log(`✗ ${p.nombre.padEnd(9)} clave cargada${desde}, pero falta ${p.requiereModelo}`);
    continue;
  }

  process.stdout.write(`… ${p.nombre.padEnd(9)} probando ${p.modelo} `);
  try {
    const r = await p.probar(valor, p.modelo);
    if (r.ok) {
      algunoFunciona = true;
      console.log(`\r✓ ${p.nombre.padEnd(9)} FUNCIONA${desde} — ${p.modelo}          `);
    } else {
      const [titulo, detalle] = explicar(r.status, r.cuerpo);
      console.log(`\r✗ ${p.nombre.padEnd(9)} ${titulo}${desde}                       `);
      console.log(`             ${detalle}`);
      console.log(`             Clave nueva: ${p.comoObtener}`);
    }
  } catch (err) {
    const timeout = err?.name === "TimeoutError";
    console.log(`\r✗ ${p.nombre.padEnd(9)} ${timeout ? "TIMEOUT" : "SIN CONEXIÓN"}${desde}      `);
    console.log(`             ${timeout ? `No respondió en ${TIMEOUT_MS / 1000}s.` : String(err?.message ?? err)}`);
  }
}

console.log("\n──────────────────────────────────────");
if (algunoFunciona) {
  console.log("✓ Al menos un proveedor responde: el asistente puede contestar.");
  console.log("  Si en la app igual falla, apagá el servidor (Ctrl+C en su ventana)");
  console.log("  y volvé a levantarlo con: npm run dev");
  console.log("  Next lee estos archivos una sola vez, al arrancar.\n");
} else {
  console.log("✗ Ningún proveedor responde.");
  if (avisos.length) {
    console.log("  Mirá primero los problemas de formato de más arriba:");
    console.log("  suelen ser la causa cuando la clave 'está bien' a simple vista.\n");
  } else {
    console.log("  Las claves están cargadas pero ninguna es aceptada.");
    console.log("  Alcanza con que UNA funcione.\n");
  }
  process.exitCode = 1;
}
