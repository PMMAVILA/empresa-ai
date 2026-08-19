"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useVoice } from "@/lib/useVoice";
import Reactor, { STATE_HINT, STATE_LABEL, type AgentState } from "@/components/Reactor";
import { Icon } from "@/components/Icon";

type Via = "voz" | "texto";
type Message = { role: "user" | "assistant"; content: string; via?: Via };

const VU_BARS = 27;

const WELCOME =
  "¡Hola! Soy tu asistente y te voy a ayudar a armar tu negocio en un par de preguntas, " +
  "nada de formularios. Para arrancar, ¿cómo te llamás?";

// Copiado del cascarón visual de Consola.tsx (chat/Consola.tsx) a
// propósito, sin tocar ese componente productivo — acá no hay
// historial que cargar de chat_messages (no existe organización
// todavía) y el destino del fetch es distinto.
export default function OnboardingConsola() {
  const router = useRouter();
  const { startListening, speak, isListening, isSpeaking } = useVoice();
  const [history, setHistory] = useState<Message[]>([
    { role: "assistant", content: WELCOME },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [orgId, setOrgId] = useState<string | null>(null);

  const threadRef = useRef<HTMLDivElement>(null);
  const vuRef = useRef<HTMLDivElement>(null);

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

      const nextHistory = [...history, { role: "user" as const, content: clean, via }];
      setHistory(nextHistory);
      setInput("");
      setLoading(true);

      try {
        const res = await fetch("/api/onboarding/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: clean,
            // Mismo criterio que el chat real: solo role/content, sin
            // el "via" (algunos proveedores rechazan campos que no
            // reconocen en el esquema de mensajes).
            history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
            orgId,
          }),
        });
        const data = await res.json();
        const reply = data.reply ?? "No pude conectarme, probá de nuevo.";
        setHistory((h) => [...h, { role: "assistant", content: reply, via }]);
        if (data.orgId) setOrgId(data.orgId);
        if (reply) speak(reply);

        if (data.done) {
          // La membresía de dueño ya existe (migración 0040), así que
          // se entra derecho a la Consola del negocio recién armado —
          // que es donde la persona puede seguir hablándole al
          // asistente sin cambiar de contexto. Antes esto iba a
          // /dashboard porque la organización todavía no era visible.
          const destino = data.orgId ?? orgId;
          setTimeout(
            () => router.push(destino ? `/dashboard/org/${destino}/chat` : "/dashboard"),
            1800
          );
        }
      } catch {
        setHistory((h) => [
          ...h,
          { role: "assistant", content: "No pude conectarme. Revisá tu conexión y probá de nuevo.", via },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [history, loading, orgId, router, speak]
  );

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history, loading]);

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

  const vuCells = useMemo(() => Array.from({ length: VU_BARS }, (_, i) => <i key={i} />), []);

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
          style={{ letterSpacing: ".26em", color: "var(--amber)", textShadow: "0 0 18px rgba(255,176,32,.75)" }}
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
        aria-label="Conversación de bienvenida"
      >
        {history.map((m, i) => {
          const me = m.role === "user";
          return (
            <div key={i} className={`turn ${me ? "turn-me" : ""}`}>
              <span className={`who ${me ? "who-me" : "who-ai"}`}>{me ? "VOS" : "IA"}</span>
              <div className="min-w-0">
                <div className={`say ${me ? "say-me" : "say-ai"}`}>{m.content}</div>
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
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send(input, "texto")}
          placeholder="…o escribí acá"
          aria-label="Mensaje para el asistente"
          enterKeyHint="send"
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
