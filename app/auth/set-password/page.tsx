"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Ambient from "@/components/Ambient";
import Field from "@/components/Field";
import { IconSprite } from "@/components/Icon";
import { Panel } from "@/components/Page";
import { createClient } from "@/lib/supabase/client";

// Gap real detectado al reemplazar Resend: inviteUserByEmail() crea
// la cuenta SIN contraseña por diseño — la persona llega autenticada
// (vía el link de invitación, que ya dejó la sesión seteada en
// app/auth/confirm/page.tsx) y recién acá elige la suya. Sin esta
// pantalla, un usuario invitado quedaba con una sesión de una sola
// vez, sin ninguna forma de volver a entrar después.
export default function SetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.replace("/auth/login");
        return;
      }
      setChecking(false);
    });
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    const password = formData.get("password") as string;
    const confirm = formData.get("confirm") as string;

    if (password !== confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    router.replace("/dashboard");
  }

  if (checking) return null;

  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-5 py-10">
        <div className="text-center">
          <h1 className="stage-title">EMPRESA AI</h1>
        </div>

        <div className="w-full max-w-sm">
          <Panel title="Elegí tu contraseña" icon="core">
            <form onSubmit={handleSubmit} className="relative z-10 flex flex-col gap-3">
              <Field
                label="Contraseña"
                name="password"
                type="password"
                required
                minLength={6}
                hint="Mínimo 6 caracteres."
              />
              <Field label="Repetila" name="confirm" type="password" required minLength={6} />
              {error && (
                <p className="text-sm" style={{ color: "var(--spark)" }}>
                  {error}
                </p>
              )}
              <button type="submit" disabled={saving} className="btn-hud btn-hud-primary mt-1">
                {saving ? "Guardando..." : "Guardar y entrar"}
              </button>
            </form>
          </Panel>
        </div>
      </main>
    </>
  );
}
