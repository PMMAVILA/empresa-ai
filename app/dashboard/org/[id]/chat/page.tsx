"use client";

import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useVoice } from "@/lib/useVoice";

type TableData = { columns: string[]; rows: Record<string, unknown>[] };
type Message = { role: "user" | "assistant"; content: string; table?: TableData | null };

function MessageTable({ table }: { table: TableData }) {
  return (
    <div className="overflow-x-auto border rounded mt-1">
      <table className="text-xs w-full">
        <thead>
          <tr>
            {table.columns.map((col) => (
              <th key={col} className="text-left px-2 py-1 border-b font-medium">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>
              {table.columns.map((col) => (
                <td key={col} className="px-2 py-1 border-b">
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

      // "history" tiene un campo "table" (solo para mostrar en esta
      // pantalla) que los proveedores de IA no reconocen en su
      // esquema de mensajes y rechazan de plano — se manda solo
      // role/content, como espera cualquier API de chat.
      const res = await fetch(`/api/org/${orgId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: history.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      const reply = data.reply ?? data.error ?? "";

      setHistory((h) => [...h, { role: "assistant", content: reply, table: data.table ?? null }]);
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
          <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <p className="text-sm border rounded px-3 py-2">{m.content}</p>
            {m.table && <MessageTable table={m.table} />}
          </div>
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
