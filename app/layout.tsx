import type { Metadata } from "next";
import { Inter, Orbitron, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// Tres roles tipográficos (ver README, "Tema visual"):
//   display → titulares y cifras del HUD
//   mono    → etiquetas, metadatos y todo dato tabular
//   body    → texto corrido
const body = Inter({ subsets: ["latin"], variable: "--font-body" });
const display = Orbitron({
  subsets: ["latin"],
  weight: ["700", "900"],
  variable: "--font-display",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Empresa AI",
  description: "Plataforma empresarial AI-native — Fase 0",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body
        className={`${body.variable} ${display.variable} ${mono.variable} font-sans`}
      >
        {children}
      </body>
    </html>
  );
}
