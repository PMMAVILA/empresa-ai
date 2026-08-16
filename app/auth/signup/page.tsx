import Link from "next/link";
import Ambient from "@/components/Ambient";
import Field from "@/components/Field";
import { IconSprite } from "@/components/Icon";
import { Panel } from "@/components/Page";
import { signup } from "./actions";

export default function SignupPage() {
  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-5 py-10">
        <div className="text-center">
          <h1 className="stage-title">EMPRESA AI</h1>
        </div>

        <div className="w-full max-w-sm">
          <Panel title="Crear cuenta" icon="core">
            <form action={signup} className="relative z-10 flex flex-col gap-3">
              <Field label="Email" name="email" type="email" required placeholder="vos@empresa.com" />
              <Field
                label="Contraseña"
                name="password"
                type="password"
                required
                minLength={6}
                hint="Mínimo 6 caracteres."
              />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">Registrarme</button>
            </form>
          </Panel>
        </div>

        <p className="text-sm" style={{ color: "var(--ink-2)" }}>
          ¿Ya tenés cuenta? <Link href="/auth/login">Iniciá sesión</Link>
        </p>
      </main>
    </>
  );
}
