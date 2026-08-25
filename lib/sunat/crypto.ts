// Cifrado en la capa de aplicación para los secretos de
// organization_sunat_credentials (clave SOL, contraseña del
// certificado, el certificado .pfx). Ver el comentario al inicio de
// supabase/migrations/0052_sunat_credenciales.sql para el porqué: la
// clave SOL filtrada permite firmar documentos tributarios a nombre de
// la empresa ante SUNAT, así que la base nunca debe verla en texto
// plano — solo bytes cifrados.
//
// AES-256-GCM con node:crypto (sin dependencia nueva). La clave de
// cifrado vive en SUNAT_CREDENTIALS_ENCRYPTION_KEY (env var, fuera de
// Supabase) — quien tenga acceso a la base de datos pero no al
// servidor de aplicación no puede leer estos campos.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITMO = "aes-256-gcm";
const LARGO_IV = 12; // recomendado por node:crypto para GCM

function obtenerClave(): Buffer {
  const clave = process.env.SUNAT_CREDENTIALS_ENCRYPTION_KEY;
  if (!clave) {
    throw new Error(
      "SUNAT_CREDENTIALS_ENCRYPTION_KEY no está configurada — no se pueden " +
        "leer ni guardar credenciales SUNAT sin ella."
    );
  }
  const buffer = Buffer.from(clave, "base64");
  if (buffer.length !== 32) {
    throw new Error(
      "SUNAT_CREDENTIALS_ENCRYPTION_KEY debe ser una clave de 32 bytes " +
        "en base64 (ej. `openssl rand -base64 32`)."
    );
  }
  return buffer;
}

export interface ValorCifrado {
  cifrado: Buffer;
  iv: Buffer;
  tag: Buffer;
}

export function cifrar(texto: string | Buffer): ValorCifrado {
  const iv = randomBytes(LARGO_IV);
  const cipher = createCipheriv(ALGORITMO, obtenerClave(), iv);
  const entrada = typeof texto === "string" ? Buffer.from(texto, "utf8") : texto;
  const cifrado = Buffer.concat([cipher.update(entrada), cipher.final()]);
  return { cifrado, iv, tag: cipher.getAuthTag() };
}

export function descifrar(valor: ValorCifrado): Buffer {
  const decipher = createDecipheriv(ALGORITMO, obtenerClave(), valor.iv);
  decipher.setAuthTag(valor.tag);
  return Buffer.concat([decipher.update(valor.cifrado), decipher.final()]);
}

export function descifrarTexto(valor: ValorCifrado): string {
  return descifrar(valor).toString("utf8");
}

// Postgres (vía PostgREST/supabase-js) representa `bytea` como texto
// hexadecimal con prefijo "\x" — así entra y sale por la API, no como
// base64 ni como el buffer crudo.
export function bufferAHexBytea(buf: Buffer): string {
  return "\\x" + buf.toString("hex");
}

export function hexByteaABuffer(hex: string): Buffer {
  if (!hex.startsWith("\\x")) {
    throw new Error(`valor bytea con formato inesperado (no empieza con \\x): "${hex.slice(0, 10)}..."`);
  }
  return Buffer.from(hex.slice(2), "hex");
}
