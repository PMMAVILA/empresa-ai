// Día 1 del plan (docs/plan-facturacion-sunat.md): el cifrado de
// organization_sunat_credentials tiene que ser reversible con la
// misma clave, y romper claramente sin ella — nunca fallar en
// silencio y guardar algo sin cifrar.
import { describe, it, expect, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { cifrar, descifrar, descifrarTexto, bufferAHexBytea, hexByteaABuffer } from "@/lib/sunat/crypto";

beforeEach(() => {
  process.env.SUNAT_CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("cifrar/descifrar", () => {
  it("recupera el texto original", () => {
    const original = "clave-sol-super-secreta";
    const valor = cifrar(original);
    expect(descifrarTexto(valor)).toBe(original);
  });

  it("recupera bytes binarios (para el .pfx)", () => {
    const original = randomBytes(256);
    const valor = cifrar(original);
    expect(descifrar(valor).equals(original)).toBe(true);
  });

  it("nunca deja el texto plano visible en el resultado cifrado", () => {
    const original = "clave-sol-super-secreta";
    const valor = cifrar(original);
    expect(valor.cifrado.toString("utf8")).not.toContain(original);
  });

  it("produce un IV distinto cada vez (no determinista)", () => {
    const a = cifrar("mismo-texto");
    const b = cifrar("mismo-texto");
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.cifrado.equals(b.cifrado)).toBe(false);
  });

  it("falla al descifrar con la clave equivocada", () => {
    const valor = cifrar("clave-sol-super-secreta");
    process.env.SUNAT_CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    expect(() => descifrar(valor)).toThrow();
  });

  it("falla si el tag de autenticación fue alterado (detecta manipulación)", () => {
    const valor = cifrar("clave-sol-super-secreta");
    valor.tag[0] ^= 0xff;
    expect(() => descifrar(valor)).toThrow();
  });

  it("exige que la clave de entorno esté configurada", () => {
    delete process.env.SUNAT_CREDENTIALS_ENCRYPTION_KEY;
    expect(() => cifrar("algo")).toThrow(/SUNAT_CREDENTIALS_ENCRYPTION_KEY/);
  });

  it("exige que la clave tenga 32 bytes", () => {
    process.env.SUNAT_CREDENTIALS_ENCRYPTION_KEY = randomBytes(16).toString("base64");
    expect(() => cifrar("algo")).toThrow(/32 bytes/);
  });
});

describe("bufferAHexBytea/hexByteaABuffer", () => {
  it("hace roundtrip con el formato bytea de Postgres (\\x + hex)", () => {
    const original = Buffer.from("clave secreta con acentos: ñ á é", "utf8");
    const hex = bufferAHexBytea(original);
    expect(hex.startsWith("\\x")).toBe(true);
    expect(hexByteaABuffer(hex).equals(original)).toBe(true);
  });

  it("rechaza un valor que no viene en formato bytea", () => {
    expect(() => hexByteaABuffer("no-es-bytea")).toThrow(/formato inesperado/);
  });
});
