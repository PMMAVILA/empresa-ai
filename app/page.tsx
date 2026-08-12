import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Empresa AI</h1>
      <p className="text-sm text-gray-500">
        Paso 3 — autenticación. El producto se construye por fases.
      </p>
      <div className="flex gap-4 text-sm">
        <Link href="/auth/login" className="underline">
          Iniciar sesión
        </Link>
        <Link href="/auth/signup" className="underline">
          Registrarme
        </Link>
      </div>
    </main>
  );
}
