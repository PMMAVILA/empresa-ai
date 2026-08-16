import Link from "next/link";
import Ambient from "@/components/Ambient";
import { IconSprite } from "@/components/Icon";
import { Panel } from "@/components/Page";

export default function SignUpSuccessPage() {
  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-5">
        <div className="w-full max-w-sm">
          <Panel title="Revisá tu email" icon="check">
            <p className="relative z-10 text-sm" style={{ color: "var(--ink-2)" }}>
              Te mandamos un link de confirmación. Hacé clic ahí para activar tu
              cuenta y poder iniciar sesión.
            </p>
            <Link href="/auth/login" className="btn-hud mt-4 w-full no-underline">
              Ir a iniciar sesión
            </Link>
          </Panel>
        </div>
      </main>
    </>
  );
}
