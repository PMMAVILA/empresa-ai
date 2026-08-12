export default function AuthErrorPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-2 px-6 text-center">
      <h1 className="text-xl font-semibold">Algo salió mal</h1>
      <p className="text-sm text-gray-500 max-w-sm">
        {searchParams.error ?? "Error desconocido de autenticación."}
      </p>
    </main>
  );
}
