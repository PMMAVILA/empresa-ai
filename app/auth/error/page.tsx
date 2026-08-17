import Link from "next/link";
import Ambient from "@/components/Ambient";
import { IconSprite } from "@/components/Icon";
import { Panel } from "@/components/Page";

export default async function AuthErrorPage(
  props: {
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-5">
        <div className="w-full max-w-sm">
          <Panel title="Algo salió mal" icon="alert">
            <p className="relative z-10 text-sm" style={{ color: "var(--ink-2)" }}>
              {searchParams.error ?? "Error desconocido de autenticación."}
            </p>
            <Link href="/auth/login" className="btn-hud mt-4 w-full no-underline">
              Volver a intentar
            </Link>
          </Panel>
        </div>
      </main>
    </>
  );
}
