import Link from "next/link";
import { signup } from "./actions";

export default function SignupPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6">
      <h1 className="text-xl font-semibold">Crear cuenta</h1>
      <form action={signup} className="flex flex-col gap-3 w-full max-w-sm">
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
          minLength={6}
          className="border rounded px-3 py-2"
        />
        <button
          type="submit"
          className="bg-black text-white rounded px-3 py-2"
        >
          Registrarme
        </button>
      </form>
      <p className="text-sm text-gray-500">
        ¿Ya tenés cuenta? <Link href="/auth/login" className="underline">Iniciá sesión</Link>
      </p>
    </main>
  );
}
