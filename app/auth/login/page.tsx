import Link from "next/link";
import { login } from "./actions";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6">
      <h1 className="text-xl font-semibold">Iniciar sesión</h1>
      <form action={login} className="flex flex-col gap-3 w-full max-w-sm">
        <input
          name="email"
          type="email"
          placeholder="Email"
          required
          className="border rounded px-3 py-2"
        />
        <input
          name="password"
          type="password"
          placeholder="Contraseña"
          required
          className="border rounded px-3 py-2"
        />
        <button
          type="submit"
          className="bg-black text-white rounded px-3 py-2"
        >
          Entrar
        </button>
      </form>
      <p className="text-sm text-gray-500">
        ¿No tenés cuenta? <Link href="/auth/signup" className="underline">Registrate</Link>
      </p>
    </main>
  );
}
