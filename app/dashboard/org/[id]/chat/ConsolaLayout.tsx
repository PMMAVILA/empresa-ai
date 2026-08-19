"use client";

import { useEffect, useState } from "react";
import Board, { type BoardItem } from "@/components/Board";
import { Icon } from "@/components/Icon";
import Consola from "./Consola";

/**
 * Distribución de la consola: el asistente al centro, tarjetas a los
 * costados. Existe como componente cliente sólo para que las dos
 * columnas compartan un único interruptor de "reorganizar" — los
 * widgets en sí siguen renderizándose en el servidor y llegan por
 * props ya armados.
 */
export default function ConsolaLayout({
  orgId,
  pendientes,
  analisis,
}: {
  orgId: string;
  pendientes: BoardItem[];
  analisis: BoardItem[];
}) {
  const [arranging, setArranging] = useState(false);

  useEffect(() => {
    document.body.classList.toggle("arranging", arranging);
    return () => document.body.classList.remove("arranging");
  }, [arranging]);

  const hayPendientes = pendientes.length > 0;
  const hayAnalisis = analisis.length > 0;
  const hayLaterales = hayPendientes || hayAnalisis;

  // Bug real: acá había una sola plantilla de tres columnas fija
  // (290px · 1fr · 290px) mientras los dos costados son condicionales.
  // Sin el aside izquierdo, el chat caía por colocación automática en
  // la PRIMERA columna — la de 290px. Medido en Chromium a 1440px: en
  // dos de los cuatro escenarios el chat quedaba en 290px en vez de
  // ~1150. El peor caso es el de una organización sin datos, que es
  // justo donde aterriza quien recién termina el onboarding.
  //
  // Las cuatro variantes se escriben completas y literales porque
  // Tailwind escanea el código fuente: una clase armada por
  // concatenación no llega a generarse.
  const columnas =
    hayPendientes && hayAnalisis
      ? "xl:grid-cols-[minmax(0,290px)_minmax(0,1fr)_minmax(0,290px)]"
      : hayPendientes
        ? "xl:grid-cols-[minmax(0,290px)_minmax(0,1fr)]"
        : hayAnalisis
          ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,290px)]"
          : "";

  return (
    <>
      {hayLaterales && (
        <div className="mb-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setArranging((v) => !v)}
            className={`btn-hud ${arranging ? "btn-hud-on" : ""}`}
            aria-pressed={arranging}
          >
            <Icon name="layout" size={15} />
            {arranging ? "Listo" : "Reorganizar"}
          </button>
          {arranging && (
            <p className="label" role="status">
              Arrastrá las tarjetas o usá ← → sobre el mango
            </p>
          )}
        </div>
      )}

      <div className={`grid items-start gap-4 ${columnas}`}>
        {hayPendientes && (
          <aside className="order-2 flex flex-col gap-3 xl:order-none xl:sticky xl:top-24">
            <p className="label px-1">Pendientes</p>
            <Board
              items={pendientes}
              storageKey={`nucleo.pendientes.${orgId}`}
              columns={1}
              arranging={arranging}
            />
          </aside>
        )}

        {/* Sin tarjetas al costado el chat ocuparía todo el ancho de la
            pantalla, que para leer una conversación es peor que quedar
            corto: se centra con un ancho máximo cómodo. */}
        <div
          className={`order-1 min-w-0 xl:order-none ${
            hayLaterales ? "" : "mx-auto w-full max-w-3xl"
          }`}
        >
          <Consola orgId={orgId} />
        </div>

        {hayAnalisis && (
          <aside className="order-3 flex flex-col gap-3 xl:order-none xl:sticky xl:top-24">
            <p className="label px-1">Análisis</p>
            <Board
              items={analisis}
              storageKey={`nucleo.analisis.${orgId}`}
              columns={1}
              arranging={arranging}
            />
          </aside>
        )}
      </div>
    </>
  );
}
