import { config } from "dotenv";

// Mismo criterio que scripts/diagnostico-ia.mjs: las claves reales
// viven en .env.local, nunca en el repo.
config({ path: ".env.local" });
