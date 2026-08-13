import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function AuditPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    redirect("/auth/login");
  }

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("id, entity_type, entity_id, action, old_data, new_data, created_at, profiles(email, full_name)")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href={`/dashboard/org/${params.id}`} className="text-xs underline text-gray-500">
          ← Organización
        </Link>
        <h1 className="text-xl font-semibold">Auditoría</h1>
      </div>

      <div className="w-full max-w-md flex flex-col gap-2">
        {logs?.map((l: any) => (
          <details key={l.id} className="border rounded px-3 py-2 text-sm">
            <summary className="cursor-pointer">
              <span className="font-medium">{l.action}</span> · {l.entity_type} ·{" "}
              {l.profiles?.full_name || l.profiles?.email || "sistema"} ·{" "}
              {new Date(l.created_at).toLocaleString()}
            </summary>
            <pre className="text-xs bg-gray-50 rounded p-2 mt-2 overflow-x-auto">
              {JSON.stringify({ old: l.old_data, new: l.new_data }, null, 2)}
            </pre>
          </details>
        ))}
        {logs?.length === 0 && (
          <p className="text-sm text-gray-500">Sin actividad registrada todavía.</p>
        )}
      </div>
    </main>
  );
}
