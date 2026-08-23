"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVoice } from "@/lib/useVoice";
import { createClient } from "@/lib/supabase/client";
import Reactor, {
  STATE_HINT,
  STATE_LABEL,
  type AgentState,
} from "@/components/Reactor";
import { Icon } from "@/components/Icon";
import RichText from "@/components/RichText";
import Adjuntos, { type Adjunto } from "./Adjuntos";
import { subirYLeerAdjunto } from "./actions";

type TableData = { columns: string[]; rows: Record<string, unknown>[] };
type Via = "voz" | "texto";
type Message = {
  role: "user" | "assistant";
  content: string;
  /** Ausente en los turnos que vienen de la base: `chat_messages` no
   *  guarda la modalidad, y marcarlos como "texto" sería inventarlo. */
  via?: Via;
  table?: TableData | null;
  adjuntos?: Adjunto[] | null;
  fuentes?: { tool: string; label: string; count?: number }[] | null;
};

const VU_BARS = 27;

function MessageTable({ table }: { table: TableData }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-md border">
      <table className="w-full text-xs">
        <thead>
          <tr>
            {table.columns.map((col) => (
              <th key={col} className="label border-b px-2 py-1.5 text-left">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="mono">
          {table.rows.map((row, i) => (
            <tr key={i}>
              {table.columns.map((col) => (
                <td key={col} className="border-b px-2 py-1.5">
                  {row[col] === null || row[col] === undefined ? "" : String(row[col])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Consola({ orgId }: { orgId: string }) {
  const { startListening, speak, isListening, isSpeaking } = useVoice();
  const [history, setHistory] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [subiendo, setSubiendo] = useState(false);

  // Paso 22 (memoria conversacional): el servidor persiste el hilo en
  // `chat_messages` y esa es la fuente real. Al montar se carga lo que
  // ya existe — antes se perdía todo al recargar la página.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("chat_messages")
        .select("role, content, table_data, attachments, sources")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true })
        .limit(50);
      if (!cancelado && data) {
        setHistory(
          data.map((m) => ({
            role: m.role as Message["role"],
            content: m.content,
            table: (m.table_data as Message["table"]) ?? null,
            adjuntos: (m.attachments as Adjunto[] | null) ?? null,
            fuentes: (m.sources as Message["fuentes"]) ?? null,
          }))
        );
      }
      if (!cancelado) setLoadingHistory(false);
    })();
    return () => {
      cancelado = true;
    };
  }, [orgId]);

  const threadRef = useRef<HTMLDivElement>(null);
  const vuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /**
   * Adjuntar una foto o un archivo. Lo leído no se carga solo: llega
   * como un mensaje del asistente que propone los datos, y la persona
   * confirma hablando en la vuelta siguiente. La acción también deja
   * ese mensaje en `chat_messages`, así que el orquestador lo ve en el
   * historial cuando le digan "sí, cargalo".
   */
  const adjuntar = useCallback(
    async (file: File) => {
      if (subiendo || loading) return;
      setSubiendo(true);
      setHistory((h) => [
        ...h,
        { role: "user", content: `📎 ${file.name}`, via: "texto" },
      ]);

      try {
        const fd = new FormData();
        fd.append("file", file);
        const r = await subirYLeerAdjunto(orgId, fd);
        const texto = r.ok ? r.mensaje : r.error;
        setHistory((h) => [...h, { role: "assistant", content: texto, via: "texto" }]);
        if (r.ok) speak("Leí el documento. Decime si lo cargo.");
      } catch {
        setHistory((h) => [
          ...h,
          {
            role: "assistant",
            content: "No pude subir el archivo. Revisá tu conexión y probá de nuevo.",
            via: "texto",
          },
        ]);
      } finally {
        setSubiendo(false);
      }
    },
    [orgId, subiendo, loading, speak]
  );

  // El estado del reactor se deriva del estado real de la voz y del
  // pedido en curso — no hay una máquina de estados aparte que
  // pudiera desincronizarse de lo que está pasando.
  const state: AgentState = isListening
    ? "listening"
    : loading
      ? "thinking"
      : isSpeaking
        ? "speaking"
        : "idle";

  const send = useCallback(
    async (text: string, via: Via) => {
      const clean = text.trim();
      if (!clean || loading) return;

      setHistory((h) => [...h, { role: "user", content: clean, via }]);
      setInput("");
      setLoading(true);

      try {
        // El servidor lee el historial de `chat_messages` directo, así
        // que no hace falta mandarlo en cada pedido.
        const res = await fetch(`/api/org/${orgId}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: clean }),
        });
        const data = await res.json();
        const reply = data.reply ?? data.error ?? "";
        setHistory((h) => [
          ...h,
          {
            role: "assistant",
            content: reply,
            via,
            table: data.table ?? null,
            adjuntos: data.adjuntos ?? null,
            fuentes: data.fuentes ?? null,
          },
        ]);
        if (reply) speak(reply);
      } catch {
        setHistory((h) => [
          ...h,
          {
            role: "assistant",
            content: "No pude conectarme. Revisá tu conexión y probá de nuevo.",
            via,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, orgId, speak]
  );

  // El hilo sigue al último turno.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history, loading]);

  // Vúmetro alimentado por el mismo bucle del reactor: escribe
  // transform (compositor) en vez de height, y no monta un rAF propio.
  const onVu = useCallback(
    (energy: number, t: number) => {
      const el = vuRef.current;
      if (!el) return;
      const live = isListening || isSpeaking;
      const bars = el.children;
      const mid = (VU_BARS - 1) / 2;
      for (let i = 0; i < bars.length; i++) {
        const env = 1 - (Math.abs(i - mid) / mid) * 0.72;
        const v = live
          ? 0.14 + Math.abs(Math.sin(t * 8.5 + i * 0.62)) * 0.86 * energy * env
          : 0.14;
        (bars[i] as HTMLElement).style.transform = `scaleY(${v.toFixed(3)})`;
      }
    },
    [isListening, isSpeaking]
  );

  const vuCells = useMemo(
    () => Array.from({ length: VU_BARS }, (_, i) => <i key={i} />),
    []
  );

  return (
    <section
      className="relative flex flex-col items-center gap-4 overflow-hidden rounded-2xl border p-4 md:h-[calc(100dvh-200px)] md:p-6"
      style={{
        background:
          "radial-gradient(130% 76% at 50% 0%,rgba(255,176,32,.11),transparent 62%),rgba(10,8,6,.72)",
        borderColor: "var(--line)",
      }}
    >
      <button
        type="button"
        className="reactor h-[150px] w-[150px] flex-none md:h-[196px] md:w-[196px]"
        onClick={() => !isListening && startListening((t) => send(t, "voz"))}
        aria-label="Hablar con el asistente"
      >
        <span className="orb-halo" />
        <Reactor state={state} size={196} onVu={onVu} />
      </button>

      <div className="relative z-10 text-center">
        <div
          className="hud text-[13px]"
          style={{
            letterSpacing: ".26em",
            color: "var(--amber)",
            textShadow: "0 0 18px rgba(255,176,32,.75)",
          }}
          role="status"
        >
          {STATE_LABEL[state]}
        </div>
        <p className="mt-1.5 text-sm" style={{ color: "var(--ink-2)" }}>
          {STATE_HINT[state]}
        </p>
      </div>

      <div className="vu relative z-10" ref={vuRef} aria-hidden="true">
        {vuCells}
      </div>

      <div
        ref={threadRef}
        className="transcript relative z-10 w-full max-w-[640px]"
        role="log"
        aria-live="polite"
        aria-label="Conversación con el asistente"
      >
        {loadingHistory && (
          <p className="py-6 text-center text-sm" style={{ color: "var(--ink-3)" }}>
            Recuperando la conversación…
          </p>
        )}
        {!loadingHistory && history.length === 0 && (
          <p className="py-6 text-center text-sm" style={{ color: "var(--ink-3)" }}>
            Preguntale por tus ventas, tu stock o quién te debe plata.
          </p>
        )}

        {history.map((m, i) => {
          const me = m.role === "user";
          return (
            <div key={i} className={`turn ${me ? "turn-me" : ""}`}>
              <span className={`who ${me ? "who-me" : "who-ai"}`}>
                {me ? "VOS" : "IA"}
              </span>
              <div className="min-w-0">
                <div className={`say ${me ? "say-me" : "say-ai"}`}>
                  <RichText>{m.content}</RichText>
                </div>
                {m.table && <MessageTable table={m.table} />}
                {m.adjuntos && m.adjuntos.length > 0 && (
                  <Adjuntos adjuntos={m.adjuntos} />
                )}
                {m.fuentes && m.fuentes.length > 0 && (
                  // De dónde salió el número. En contabilidad, poder
                  // auditar la respuesta es lo que separa "me sirve"
                  // de "no me la creo".
                  <p className="fuentes">
                    Salió de{" "}
                    {m.fuentes
                      .map((f) =>
                        f.count !== undefined ? `${f.count} ${f.label}` : f.label
                      )
                      .join(" · ")}
                  </p>
                )}
                {m.via && (
                  <div className="via">
                    <Icon name={m.via === "voz" ? "mic" : "keyboard"} size={11} />
                    {m.via === "voz" ? "Por voz" : "Escrito"}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="turn">
            <span className="who who-ai">IA</span>
            <div className="dots">
              <i />
              <i />
              <i />
            </div>
          </div>
        )}
      </div>

      <div className="voice-dock relative z-10 w-full max-w-[640px] sticky bottom-2 md:static">
        <button
          type="button"
          className="mic-big"
          data-rec={isListening}
          onClick={() => !isListening && startListening((t) => send(t, "voz"))}
          aria-label={isListening ? "Escuchando" : "Hablar"}
        >
          <Icon name="mic" size={22} />
        </button>
        {/* Adjuntar: en el celular `capture` abre la cámara derecho,
            que es el gesto real de quien acaba de recibir una boleta
            en papel. En escritorio abre el selector de archivos. */}
        <input
          ref={fileRef}
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) adjuntar(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="icon-btn"
          onClick={() => fileRef.current?.click()}
          disabled={loading || subiendo}
          aria-label="Adjuntar una foto o un archivo"
          title="Adjuntar una foto o un archivo"
        >
          <Icon name="image" size={17} />
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send(input, "texto")}
          placeholder={subiendo ? "Leyendo el archivo…" : "…o escribí acá"}
          aria-label="Mensaje para el asistente"
          enterKeyHint="send"
          disabled={subiendo}
        />
        <button
          type="button"
          className="icon-btn btn-hud-primary"
          onClick={() => send(input, "texto")}
          disabled={loading || !input.trim()}
          aria-label="Enviar mensaje"
        >
          <Icon name="send" size={17} />
        </button>
      </div>
    </section>
  );
}
