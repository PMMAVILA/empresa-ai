import Link from "next/link";
import Ambient from "@/components/Ambient";
import { IconSprite } from "@/components/Icon";

export default function Home() {
  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
        <div className="mark" aria-hidden="true">N</div>
        <div>
          <h1 className="stage-title">EMPRESA AI</h1>
          <p className="mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
            Hablale a tu negocio y respondé con datos, no con intuición.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/auth/login" className="btn-hud btn-hud-primary no-underline">
            Iniciar sesión
          </Link>
          <Link href="/auth/signup" className="btn-hud no-underline">
            Crear cuenta
          </Link>
        </div>
      </main>
    </>
  );
}
