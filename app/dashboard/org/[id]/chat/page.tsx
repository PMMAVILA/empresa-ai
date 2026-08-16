"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useVoice } from "@/lib/useVoice";
import { createClient } from "@/lib/supabase/client";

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
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Paso 22 (memoria conversacional): el historial ya no vive solo en
  // este estado — el servidor lo persiste en chat_messages y es la
  // fuente real. Al montar, se carga lo que ya existe (antes se
  // perdía todo al recargar la página).
  useEffect(() => {
    let cancelled = false;
    async function loadHistory() {
      const supabase = createClient();
      const { data } = await supabase
        .from("chat_messages")
        .select("role, content, table_data")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: true })
        .limit(50);
      if (!cancelled && data) {
        setHistory(
          data.map((m) => ({
            role: m.role as Message["role"],
            content: m.content,
            table: (m.table_data as Message["table"]) ?? null,
          }))
        );
      }
      if (!cancelled) setLoadingHistory(false);
    }
    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  const send = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      setLoading(true);
      setHistory((h) => [...h, { role: "user", content: text }]);
      setInput("");

      // El servidor ahora carga el historial de chat_messages
      // directo — ya no hace falta mandarlo en cada request.
      const res = await fetch(`/api/org/${orgId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      const reply = data.reply ?? data.error ?? "";

      setHistory((h) => [...h, { role: "assistant", content: reply, table: data.table ?? null }]);
      setLoading(false);
      if (reply) speak(reply);
    },
    [orgId, speak]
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
        {loadingHistory && <p className="text-xs text-gray-500 text-center">Cargando conversación...</p>}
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
