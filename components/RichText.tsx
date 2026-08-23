import { Fragment, type ReactNode } from "react";

/**
 * Formato mínimo para los mensajes del asistente: **negrita** y
 * `código`.
 *
 * A propósito NO es un renderizador de markdown completo ni pasa por
 * HTML: el texto viene de un modelo de lenguaje, así que meterlo en
 * dangerouslySetInnerHTML sería confiar en una fuente que no controlamos.
 * Acá se arman nodos de React, que no pueden inyectar nada.
 *
 * La estructura de bloques (saltos de línea, listas con · o –) la
 * resuelve `white-space: pre-wrap` en `.say`, así que este componente
 * sólo se ocupa de lo que pasa dentro de una línea.
 */

// Se parten los dos marcadores en una sola pasada para que no importe
// el orden en que aparecen, y se capturan los delimitadores.
const PARTES = /(\*\*[^*]+\*\*|`[^`]+`)/g;

export function parseInline(texto: string): ReactNode[] {
  return texto.split(PARTES).map((trozo, i) => {
    if (trozo.startsWith("**") && trozo.endsWith("**") && trozo.length > 4) {
      return <strong key={i}>{trozo.slice(2, -2)}</strong>;
    }
    if (trozo.startsWith("`") && trozo.endsWith("`") && trozo.length > 2) {
      return <code key={i}>{trozo.slice(1, -1)}</code>;
    }
    return <Fragment key={i}>{trozo}</Fragment>;
  });
}

export default function RichText({ children }: { children: string }) {
  return <>{parseInline(children)}</>;
}
