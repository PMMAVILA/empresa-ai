/**
 * Carga de campañas para aplicar en una venta.
 *
 * Separado del motor a propósito: `engine.ts` es aritmética pura y se
 * prueba sin base; acá está lo único que necesita red. Lo usan la
 * pantalla de transacciones y, más adelante, la herramienta del agente.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Campana } from "./engine";

/**
 * Devuelve las campañas del negocio que podrían aplicar en esa fecha,
 * ya armadas con sus sedes, productos y códigos.
 *
 * El filtro por fecha se hace también en SQL — no porque el motor no
 * sepa (sabe: `vigente()`), sino para no traer años de promociones
 * vencidas en cada venta. El resto de las reglas (día de la semana,
 * compra mínima, código) las decide el motor.
 */
export async function cargarCampanasVigentes(
  supabase: SupabaseClient,
  orgId: string,
  fecha: string
): Promise<Campana[]> {
  const { data: filas } = await supabase
    .from("campaigns")
    .select("id, name, kind, value, starts_on, ends_on, weekdays, min_amount, active")
    .eq("organization_id", orgId)
    .eq("active", true)
    .or(`starts_on.is.null,starts_on.lte.${fecha}`)
    .or(`ends_on.is.null,ends_on.gte.${fecha}`);

  const campanas = (filas ?? []) as Campana[];
  if (campanas.length === 0) return [];

  const ids = campanas.map((c) => c.id);

  const [{ data: sedes }, { data: productos }, { data: codigos }] = await Promise.all([
    supabase.from("campaign_locations").select("campaign_id, location_id").in("campaign_id", ids),
    supabase.from("campaign_products").select("campaign_id, product_id").in("campaign_id", ids),
    supabase
      .from("campaign_codes")
      .select("campaign_id, code, active, max_uses, used_count")
      .in("campaign_id", ids),
  ]);

  return campanas.map((c) => ({
    ...c,
    location_ids: (sedes ?? [])
      .filter((s: { campaign_id: string }) => s.campaign_id === c.id)
      .map((s: { location_id: string }) => s.location_id),
    product_ids: (productos ?? [])
      .filter((p: { campaign_id: string }) => p.campaign_id === c.id)
      .map((p: { product_id: string }) => p.product_id),
    codes: (codigos ?? []).filter((k: { campaign_id: string }) => k.campaign_id === c.id),
  }));
}
