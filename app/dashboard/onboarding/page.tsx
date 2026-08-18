import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Ambient from "@/components/Ambient";
import { IconSprite } from "@/components/Icon";
import { PageHead } from "@/components/Page";
import OnboardingConsola from "./OnboardingConsola";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub as string | undefined;
  if (!userId) {
    redirect("/auth/login");
  }

  // Esto es solo para la primera vez — si ya tiene alguna
  // organización, no tiene sentido volver a pasar por acá. Excepciones
  // (mismo criterio que app/dashboard/page.tsx): el control maestro
  // (acumula membresías por diseño, no significa que tenga su propio
  // negocio) y cualquier owner (puede querer arrancar un segundo
  // negocio — pasa por el mismo gate de aprobación que cualquiera).
  // También se redirige si ya hay una solicitud pendiente propia —
  // evita acumular pedidos duplicados mientras se espera aprobación.
  const [{ data: roles }, { data: isPlatformAdmin }, { data: pendingRequests }] =
    await Promise.all([
      supabase.from("organization_members").select("role").eq("user_id", userId),
      supabase.rpc("am_i_platform_admin"),
      supabase.rpc("my_pending_owner_requests"),
    ]);

  const isOwnerAnywhere = (roles ?? []).some((r) => r.role === "owner");
  const hasPendingRequest = (pendingRequests ?? []).length > 0;

  if (((roles ?? []).length > 0 && !isOwnerAnywhere && !isPlatformAdmin) || hasPendingRequest) {
    redirect("/dashboard");
  }

  return (
    <>
      <IconSprite />
      <Ambient />

      <main className="relative z-10 mx-auto w-full max-w-2xl px-5 py-10">
        <PageHead
          title="ARMEMOS TU NEGOCIO"
          description="Un par de preguntas y ya podés empezar — nada de formularios."
        />
        <OnboardingConsola />
      </main>
    </>
  );
}
