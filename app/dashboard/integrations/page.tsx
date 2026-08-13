import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { disconnectGoogle } from "./actions";

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  const { data: integration } = await supabase
    .from("user_integrations")
    .select("email")
    .eq("user_id", userId)
    .eq("provider", "google")
    .single();

  return (
    <main className="min-h-screen flex flex-col items-center gap-6 px-6 py-10">
      <div className="w-full max-w-md flex flex-col gap-1 text-center">
        <Link href="/dashboard" className="text-xs underline text-gray-500">
          ← Dashboard
        </Link>
        <h1 className="text-xl font-semibold">Cuentas conectadas</h1>
      </div>

      {searchParams.error && (
        <p className="text-sm text-red-600 max-w-md text-center">
          {searchParams.error}
        </p>
      )}

      <div className="w-full max-w-md border rounded px-4 py-3 flex items-center justify-between text-sm">
        <div>
          <p className="font-medium">Gmail y Calendar</p>
          {integration ? (
            <p className="text-gray-500">Conectado como {integration.email}</p>
          ) : (
            <p className="text-gray-500">No conectado</p>
          )}
        </div>

        {integration ? (
          <form action={disconnectGoogle}>
            <button type="submit" className="border rounded px-3 py-2 text-sm">
              Desconectar
            </button>
          </form>
        ) : (
          <a
            href="/api/auth/google/connect"
            className="bg-black text-white rounded px-3 py-2 text-sm"
          >
            Conectar con Google
          </a>
        )}
      </div>
    </main>
  );
}
