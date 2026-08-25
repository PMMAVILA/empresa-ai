/**
 * Credenciales del emisor electrónico de una organización.
 *
 * Se leen con service role y sólo desde el servidor, en el momento de
 * emitir. La tabla `organization_billing` no tiene policy de SELECT
 * (migración 0053), así que no hay forma de leerla con la clave
 * pública ni siendo dueño: el token nunca llega al navegador.
 *
 * Quien llama tiene que haber verificado ANTES, con el cliente normal
 * y RLS, que la persona pertenece a esa organización. Este módulo no
 * autoriza nada — sólo lee.
 */
import { createServiceClient } from "@/lib/supabase/service";

export interface CredencialesEmisor {
  proveedor: string;
  api_url: string;
  api_token: string;
  es_prueba: boolean;
}

export async function credencialesDe(orgId: string): Promise<CredencialesEmisor | null> {
  const supabase = createServiceClient();

  const { data } = await supabase
    .from("organization_billing")
    .select("proveedor, api_url, api_token, es_prueba")
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!data?.api_url || !data?.api_token) return null;

  return {
    proveedor: data.proveedor,
    api_url: data.api_url,
    api_token: data.api_token,
    es_prueba: data.es_prueba,
  };
}
