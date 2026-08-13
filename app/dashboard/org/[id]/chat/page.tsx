"use client";

import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useVoice } from "@/lib/useVoice";

type Message = { role: "user" | "assistant"; content: string };

export default function ChatPage() {
  const params = useParams<{ id: string }>();
  const orgId = params.id;
  const { startListening, speak, isListening, isSpeaking } = useVoice();
  const [history, setHistory] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const send = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      setLoading(true);
      const nextHistory: Message[] = [...history, { role: "user", content: text }];
      setHistory(nextHistory);
      setInput("");

      const res = await fetch(`/api/org/${orgId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history }),
      });
      const data = await res.json();
      const reply = data.reply ?? data.error ?? "";

      setHistory((h) => [...h, { role: "assistant", content: reply }]);
      setLoading(false);
      if (reply) speak(reply);
    },
    [history, orgId, speak]
  );

  return (
    <main className="min-h-screen flex flex-col items-center gap-4 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${orgId}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Hablá con tu negocio</h1>
      </div>

      <div className="w-full max-w-md flex flex-col gap-2">
        {history.map((m, i) => (
          <p
            key={i}
            className={`text-sm border rounded px-3 py-2 ${
              m.role === "user" ? "self-end" : "self-start"
            }`}
          >
            {m.content}
          </p>
        ))}
        {loading && <p className="text-sm text-gray-500">Pensando...</p>}
      </div>

      <div className="w-full max-w-md flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send(input)}
          placeholder="Escribí o hablá..."
          className="border rounded px-3 py-2 text-sm flex-1"
        />
        <button
          onClick={() => send(input)}
          className="bg-black text-white rounded px-3 py-2 text-sm"
        >
          Enviar
        </button>
        <button
          onClick={() => startListening(send)}
          className="border rounded px-3 py-2 text-sm"
        >
          {isListening ? "..." : "🎤"}
        </button>
      </div>

      {isSpeaking && <p className="text-xs text-gray-500">Hablando...</p>}
    </main>
  );
}
