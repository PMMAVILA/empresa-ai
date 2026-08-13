import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        core: {
          bg: "#030303",
          panel: "#0A0806",
          nucleus: "#FFF6E0",
          amber: "#FFB020",
          orange: "#FF7A1A",
          spark: "#FF3D1F",
          ghost: "#2E5A88",
        },
        // Remapeo de los tokens de Tailwind que ya usa el proyecto,
        // para que todo el UI existente adopte el tema sin editar
        // cada archivo — ver README, sección "Tema visual".
        gray: {
          50: "#0A0806",
          400: "#8A7F6E",
          500: "#B8AEA0",
        },
        red: {
          600: "#FF3D1F",
        },
        black: "#FFB020",
        white: "#1A1206",
      },
      fontFamily: {
        display: ["var(--font-display)"],
        body: ["var(--font-body)"],
      },
    },
    borderColor: ({ theme }) => ({
      ...theme("colors"),
      DEFAULT: "rgba(255, 176, 32, 0.2)",
    }),
  },
  plugins: [],
};
export default config;
