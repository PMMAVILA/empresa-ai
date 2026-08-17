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
  // organización, no tiene sentido volver a pasar por acá.
  const { count } = await supabase
    .from("organization_members")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if ((count ?? 0) > 0) {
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
