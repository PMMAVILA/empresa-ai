"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Ambient from "@/components/Ambient";
import { IconSprite } from "@/components/Icon";
import { Panel } from "@/components/Page";
import { createClient } from "@/lib/supabase/client";

// Reemplaza a la vieja app/auth/confirm/route.ts (ruta de servidor).
//
// Bug real ("Falta token_hash o type"): la plantilla de email DEFAULT
// de Supabase ({{ .ConfirmationURL }}, la que no exige plan Pro para
// usar) no manda token_hash/type como query params — apunta al
// endpoint hosteado de Supabase (auth/v1/verify), que valida el token
// EN SU PROPIO SERVIDOR y recién ahí redirige acá con la sesión ya
// armada en el FRAGMENTO de la URL (#access_token=...&refresh_token=
// ...&type=...), confirmado contra la documentación oficial ("the
// default email link will redirect the user after verification to
// the redirect URL with the session in the query fragments"). El
// fragmento nunca se manda al servidor — por eso una ruta de servidor
// no podía leerlo nunca, sin importar qué parámetro buscara. Se
// reemplaza por esta página cliente, que sí puede leer
// window.location.hash.
//
// Evita depender de un proveedor de email aparte (se probó Resend:
// gratis pero su sandbox solo entrega al propio dueño de la cuenta
// hasta verificar un dominio pago) — esto es 100% gratis y sin límite
// de destinatarios, usando el mailer nativo de Supabase tal cual.
//
// Nota: existe también un flujo PKCE (?code= en vez de #access_token=)
// que Supabase usa cuando el cliente que inicia la operación pide PKCE
// explícitamente. Se probó (signUp con flowType "pkce", el default de
// @supabase/ssr) y falló en vivo: exchangeCodeForSession() tira "PKCE
// code verifier not found in storage" pese a que la cookie del
// verifier estaba presente — una incompatibilidad real entre auth-js
// 2.112 y @supabase/ssr 0.12.4 (la versión estable más nueva). Se
// evita del todo forzando flowType: "implicit" en ambos clientes
// (lib/supabase/server.ts y lib/supabase/client.ts) — ningún flujo de
// esta app usa signInWithOAuth, así que no hay downside real. Por eso
// esta página solo maneja el formato de fragmento.
function ConfirmInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const params = new URLSearchParams(hash);

    const errorDescription = params.get("error_description") || params.get("error");
    if (errorDescription) {
      router.replace("/auth/error?error=" + encodeURIComponent(errorDescription));
      return;
    }

    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const type = params.get("type");

    if (!accessToken || !refreshToken) {
      setError("Link inválido o incompleto.");
      return;
    }

    const supabase = createClient();
    supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(({ error: sessionError }) => {
      if (sessionError) {
        router.replace("/auth/error?error=" + encodeURIComponent(sessionError.message));
        return;
      }

      if (type === "invite") {
        router.replace("/auth/set-password");
        return;
      }

      const next = searchParams.get("next");
      router.replace(next?.startsWith("/") ? next : "/dashboard");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="w-full max-w-sm">
      <Panel title="Confirmando..." icon="core">
        <p className="relative z-10 text-sm" style={{ color: "var(--ink-2)" }}>
          {error ?? "Un segundo, estamos validando tu link."}
        </p>
      </Panel>
    </div>
  );
}

export default function ConfirmPage() {
  return (
    <>
      <IconSprite />
      <Ambient />
      <main className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-6 px-5">
        <Suspense fallback={null}>
          <ConfirmInner />
        </Suspense>
      </main>
    </>
  );
}
