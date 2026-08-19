"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type Adjunto = { kind: "photo"; path: string; description?: string | null };

const VIGENCIA = 60 * 30; // segundos

/**
 * Imágenes dentro de una respuesta del asistente.
 *
 * El bucket `photos` es privado y sus URLs firmadas expiran, así que
 * el historial guarda la RUTA del archivo y la firma se hace acá, al
 * dibujar el mensaje. Firmar en el navegador es seguro y correcto: usa
 * la sesión del usuario y la policy de storage sigue exigiendo ser
 * miembro de la organización dueña de la carpeta. Si alguien no tiene
 * permiso, no obtiene URL.
 *
 * Así una conversación de hace un mes vuelve a mostrar sus imágenes,
 * en vez de quedar con enlaces vencidos.
 */
export default function Adjuntos({ adjuntos }: { adjuntos: Adjunto[] }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [fallaron, setFallaron] = useState(false);

  useEffect(() => {
    let cancelado = false;
    const fotos = adjuntos.filter((a) => a.kind === "photo");
    if (fotos.length === 0) return;

    (async () => {
      const supabase = createClient();
      const { data, error } = await supabase.storage
        .from("photos")
        .createSignedUrls(
          fotos.map((f) => f.path),
          VIGENCIA
        );
      if (cancelado) return;
      if (error || !data) {
        setFallaron(true);
        return;
      }
      const mapa: Record<string, string> = {};
      for (const f of data) {
        if (f.signedUrl && f.path) mapa[f.path] = f.signedUrl;
      }
      setUrls(mapa);
    })();

    return () => {
      cancelado = true;
    };
  }, [adjuntos]);

  if (adjuntos.length === 0) return null;

  if (fallaron) {
    return (
      <p className="row-s mt-2">No pude abrir las imágenes. Probá recargar la página.</p>
    );
  }

  return (
    <div className="adjuntos">
      {adjuntos.map((a) => {
        const url = urls[a.path];
        return (
          <figure key={a.path} className="adjunto">
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={a.description ?? "Foto del negocio"} loading="lazy" />
            ) : (
              <div className="adjunto-cargando" aria-hidden="true" />
            )}
            {a.description && <figcaption>{a.description}</figcaption>}
          </figure>
        );
      })}
    </div>
  );
}
