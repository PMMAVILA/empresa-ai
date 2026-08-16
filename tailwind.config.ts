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
          // Único color fuera de la paleta ámbar/oscura del tema
          // Crysis (Paso 17, dashboard) — justificado porque "verde =
          // gana plata" es información funcional (profit), no
          // decoración (regla color-not-decorative-only). Las
          // pérdidas reusan core.spark en vez de sumar un rojo nuevo.
          profit: "#22C55E",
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
        // `sans` se remapea a propósito: el <body> lleva `font-sans` y
        // sin esto Tailwind resolvía su stack por defecto, así que la
        // fuente de cuerpo cargada por next/font nunca llegaba a
        // aplicarse (se veía ui-sans-serif del sistema).
        sans: ["var(--font-body)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)"],
        body: ["var(--font-body)"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      // Paso 17 (dashboard): entrada con stagger para las tarjetas
      // KPI y crecimiento de barras del gráfico de tendencia. Solo
      // transform/opacity (compositor-friendly, criterio de
      // emil-design-eng) — respeta prefers-reduced-motion, ya
      // manejado globalmente en app/globals.css. Duración corta a
      // propósito: esta es la home de la organización, se va a ver
      // muchas veces por día — "decenas de veces/día → reducir
      // drásticamente" (find-animation-opportunities), no es un
      // momento raro/onboarding que se banque una animación larga.
      keyframes: {
        fadeInUp: {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        growY: {
          "0%": { transform: "scaleY(0)" },
          "100%": { transform: "scaleY(1)" },
        },
      },
      animation: {
        "fade-in-up": "fadeInUp 220ms cubic-bezier(0.23,1,0.32,1) both",
        "grow-y": "growY 260ms cubic-bezier(0.23,1,0.32,1) both",
      },
      transitionTimingFunction: {
        // Curva de ease-out más marcada que la nativa de CSS — se ve
        // más "intencional" (criterio emil-design-eng: nunca usar
        // ease-in en UI, y la ease-out nativa se siente débil).
        "out-strong": "cubic-bezier(0.23, 1, 0.32, 1)",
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
