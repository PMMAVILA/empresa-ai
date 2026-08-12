import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./actions";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user) {
    redirect("/auth/login");
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-semibold">Dashboard</h1>
      <p className="text-sm text-gray-500">Sesión activa: {user.email}</p>
      <form action={signOut}>
        <button type="submit" className="border rounded px-3 py-2 text-sm">
          Cerrar sesión
        </button>
      </form>
    </main>
  );
}
