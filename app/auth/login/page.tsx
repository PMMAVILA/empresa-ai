import Link from "next/link";
import Ambient from "@/components/Ambient";
import Field from "@/components/Field";
import { IconSprite } from "@/components/Icon";
import { Panel } from "@/components/Page";
import { login } from "./actions";

export default function LoginPage() {
  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-5 py-10">
        <div className="text-center">
          <h1 className="stage-title">EMPRESA AI</h1>
        </div>

        <div className="w-full max-w-sm">
          <Panel title="Iniciar sesión" icon="core">
            <form action={login} className="relative z-10 flex flex-col gap-3">
              <Field label="Email" name="email" type="email" required placeholder="vos@empresa.com" />
              <Field label="Contraseña" name="password" type="password" required />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">Entrar</button>
            </form>
          </Panel>
        </div>

        <p className="text-sm" style={{ color: "var(--ink-2)" }}>
          ¿No tenés cuenta? <Link href="/auth/signup">Registrate</Link>
        </p>
      </main>
    </>
  );
}
