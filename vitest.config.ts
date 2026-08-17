import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// Paso 26 (pruebas automatizadas). Vitest en vez de Jest/ts-node: es
// ESM nativo, no choca con moduleResolution:"bundler" del tsconfig
// (ts-node sí lo haría). tsconfigPaths resuelve el alias @/* sin
// tocar el tsconfig existente.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    setupFiles: ["tests/setup.ts"],
    // Tier A (tests/tools) y Tier B (tests/agent) se corren por
    // separado (npm test vs npm run test:agent) — acá se incluyen
    // los dos porque el comando exacto ya filtra la carpeta.
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000, // Tier B llama proveedores de IA reales
    hookTimeout: 30_000,
  },
});
